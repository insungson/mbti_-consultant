// POST /chat — 상담 답변을 SSE 로 준다 (docs/plan/stage2_plan.md §3, architecture.md §6.2 규칙 2)
// 스트림을 열기 전의 오류(입력 · 제공자 연결 실패)는 JSON 으로, 연 뒤의 오류는 error 이벤트로 준다.

import { createRoute, z } from "@hono/zod-openapi";
import {
  AdviceInputError,
  type AdviceEvent,
  type ChatMessage,
  type PreparedAdvice,
  type ProviderAttempt,
  type _GetAdviceInput as GetAdviceInput,
} from "@repo/core/chatbot";
import { bodyLimit } from "hono/body-limit";
import { streamSSE } from "hono/streaming";
import type { V1App } from "../app";
import { ApiError, ERRORS, ErrorSchema, errorResponse } from "../errors";
import { chatLimits, MAX_BODY_BYTES } from "../limits";
import type { LogFields } from "../log";
import { requireDevice } from "../middleware/identity";
import { clientIp, requireSession } from "../middleware/session";
import type { SessionSigner } from "../session";
import type { UsageLimiter } from "../usage";

/** 프롬프트 조립과 제공자 호출. 실제 서버는 @repo/core/chatbot 을, 테스트는 가짜 제공자를 붙인 것을 넣는다 */
export interface AdviceService {
  prepare(input: GetAdviceInput): Promise<PreparedAdvice>;
  stream(prepared: PreparedAdvice, opts: { signal: AbortSignal }): AsyncGenerator<AdviceEvent>;
}

export const PERSONA_IDS = ["career", "relationship", "growth"] as const;
/** 상대 유형(궁합 데이터)을 받는 상담사 */
const PARTNER_PERSONA = "relationship";
const TYPE_CODE = /^[EI][SN][TF][JP]$/;

/** 형식 확인용 상한. 실제 제한은 chat-limits.json 으로 한다(넘으면 message_too_long) */
const HARD_MAX_MESSAGE_CHARS = 20_000;
const HARD_MAX_HISTORY = 200;

const TypeCodeSchema = z.string().regex(TYPE_CODE).openapi({ example: "INFP", description: "16가지 유형 코드" });

const HistoryItemSchema = z
  .object({
    role: z.enum(["user", "assistant"]),
    content: z.string().min(1).max(chatLimits.history.maxCharsPerMessage),
  })
  .openapi("ChatHistoryItem");

export const ChatRequestSchema = z
  .object({
    personaId: z.enum(PERSONA_IDS).openapi({ description: "상담사. career 지온 · relationship 하랑 · growth 다온" }),
    typeCode: TypeCodeSchema,
    message: z
      .string()
      .min(1)
      .max(HARD_MAX_MESSAGE_CHARS)
      .openapi({
        example: "친구랑 다퉜는데 먼저 연락하기가 어려워요.",
        description: `이번 메시지. ${chatLimits.message.maxChars}자를 넘으면 message_too_long (글자 수는 UTF-16 단위)`,
      }),
    history: z
      .array(HistoryItemSchema)
      .max(HARD_MAX_HISTORY)
      .optional()
      .openapi({
        description:
          `이전 대화. 사용자 → 상담사 순서의 짝으로, 오래된 것부터 보낸다(끝난 답변만). ` +
          `서버는 최근 ${chatLimits.history.maxMessages}개만 쓴다`,
      }),
    partnerTypeCode: TypeCodeSchema.optional().openapi({
      example: "ENFJ",
      description: "상대 유형. personaId 가 relationship 일 때만 보낸다",
    }),
  })
  .openapi("ChatRequest");

const CrisisResourceSchema = z
  .object({
    name: z.string().openapi({ example: "자살예방상담전화" }),
    contact: z.string().openapi({ example: "109" }),
    use: z.string(),
    audience: z.string().optional(),
    hours: z.string().optional(),
    actions: z
      .array(
        z.object({
          type: z.string().openapi({ example: "tel", description: "tel 또는 sms" }),
          value: z.string().openapi({ example: "109" }),
          label: z.string().openapi({ example: "전화" }),
        }),
      )
      .optional()
      .openapi({ description: "바로 연결할 링크 (tel: / sms:)" }),
  })
  .openapi("CrisisResource");

const SafetySchema = z
  .object({
    crisis: z.boolean().openapi({ description: "참이면 답변과 상관없이 위기 안내 카드를 띄운다" }),
    resources: z.array(CrisisResourceSchema).openapi({ description: "위기가 아니면 빈 배열" }),
  })
  .openapi("ChatSafety");

export const ChatDeltaSchema = z
  .object({ text: z.string().openapi({ description: "답변 글자 조각. 온 순서대로 이어 붙인다" }) })
  .openapi("ChatDeltaEvent");

export const ChatDoneSchema = z
  .object({
    safety: SafetySchema,
    promptVersion: z.string().openapi({ example: "2.7.0" }),
    providerId: z.string().openapi({ example: "cloudflare", description: "고정 안내로 답했으면 fallback" }),
    finishReason: z.string().openapi({ example: "stop", description: "stop: 다 말함 / length: 최대 길이에서 잘림" }),
  })
  .openapi("ChatDoneEvent");

export const ChatErrorSchema = z
  .object({ error: ErrorSchema.shape.error, safety: SafetySchema })
  .openapi("ChatErrorEvent");

export const chatRoute = createRoute({
  method: "post",
  path: "/chat",
  operationId: "postChat",
  summary: "상담 답변을 스트리밍으로 받는다",
  description:
    "응답은 SSE(text/event-stream)다. 이벤트는 세 가지다.\n" +
    "- `delta` (ChatDeltaEvent): 글자 조각. 여러 번 온다\n" +
    "- `done` (ChatDoneEvent): 정상으로 끝남. 한 번\n" +
    "- `error` (ChatErrorEvent): 받다가 끊김. 받은 글자는 버리고 다시 보내게 한다. 위기였다면 safety 가 같이 온다\n\n" +
    "`done` 이나 `error` 없이 연결이 닫히면 끊긴 것으로 본다. " +
    "스트림을 열기 전의 오류(입력 · 제공자 연결 실패)는 JSON 오류로 온다. " +
    "위기 메시지는 제공자가 실패해도, 사용 한도를 넘었어도 고정 안내가 답으로 온다(providerId fallback).",
  tags: ["chat"],
  // 신원 · 세션 확인은 registerChat 에서 이 경로 앞에 건다(입력 확인보다 먼저 본다)
  middleware: [bodyLimit({ maxSize: MAX_BODY_BYTES, onError: () => { throw new ApiError("invalid_request"); } })] as const,
  request: {
    headers: z.object({
      "x-device-id": z.string().openapi({
        format: "uuid",
        example: "3f2b8c1e-9d4a-4b7c-8e21-0a1b2c3d4e5f",
        description: "기기마다 한 번 만든 익명 UUID",
      }),
      "x-session-token": z.string().openapi({ description: "POST /session 에서 받은 토큰" }),
    }),
    body: { required: true, content: { "application/json": { schema: ChatRequestSchema } } },
  },
  responses: {
    200: {
      description: "SSE 스트림 (delta … → done 또는 error)",
      content: { "text/event-stream": { schema: z.string().openapi({ example: 'event: delta\ndata: {"text":"안녕하세요"}\n\n' }) } },
    },
    400: errorResponse("입력이 틀림 (invalid_request · message_too_long)"),
    401: errorResponse("세션 토큰이 없거나 만료됨 (session_required). POST /session 으로 다시 받아 한 번 더 보낸다"),
    429: errorResponse("사용 한도를 넘음 (rate_limited). scope 와 retryAt 이 같이 온다. 위기 메시지에는 이 오류 대신 고정 안내가 온다"),
    503: errorResponse("제공자에 연결하지 못함 (provider_unavailable). 다시 보내면 된다"),
    500: errorResponse("서버 오류"),
  },
});

/**
 * 이력은 브라우저가 보내는 값이라 다시 확인한다 (P10).
 * 사용자 → 상담사 짝이 번갈아 와야 하고, 최근 것만 남긴다. system 역할은 스키마에서 이미 걸러진다.
 */
export function normalizeHistory(history: readonly ChatMessage[]): ChatMessage[] {
  if (history.length % 2 !== 0) throw new ApiError("invalid_request");
  history.forEach((item, index) => {
    if (item.role !== (index % 2 === 0 ? "user" : "assistant")) throw new ApiError("invalid_request");
  });
  return history.slice(-chatLimits.history.maxMessages).map(({ role, content }) => ({ role, content }));
}

function publicSafety(event: Extract<AdviceEvent, { type: "done" | "error" }>) {
  // 감지된 키워드(matched)는 내보내지 않는다
  return { crisis: event.safety.crisis, resources: event.safety.resources };
}

function noteAttempts(fields: LogFields, attempts: ProviderAttempt[] | undefined): void {
  const last = attempts?.at(-1);
  if (!last?.failure) return;
  fields.providerFailure = last.failure;
  if (last.status !== undefined) fields.providerStatus = last.status;
}

export interface ChatDeps {
  advice: AdviceService;
  sessions: SessionSigner;
  usage: UsageLimiter;
  now: () => Date;
  clientIpHeader?: string;
}

export function registerChat(v1: V1App, deps: ChatDeps): void {
  const { advice } = deps;
  v1.openAPIRegistry.register("ChatDeltaEvent", ChatDeltaSchema);
  v1.openAPIRegistry.register("ChatDoneEvent", ChatDoneSchema);
  v1.openAPIRegistry.register("ChatErrorEvent", ChatErrorSchema);

  v1.post(chatRoute.getRoutingPath(), requireDevice, requireSession(deps.sessions));
  v1.openapi(chatRoute, async (c) => {
    const body = c.req.valid("json");
    const fields = c.get("logFields");
    fields.personaId = body.personaId;

    if (body.message.length > chatLimits.message.maxChars) {
      throw new ApiError("message_too_long", undefined, { max: chatLimits.message.maxChars });
    }
    if (body.message.trim() === "") throw new ApiError("invalid_request");
    if (body.partnerTypeCode && body.personaId !== PARTNER_PERSONA) throw new ApiError("invalid_request");
    const history = normalizeHistory(body.history ?? []);

    let prepared: PreparedAdvice;
    try {
      prepared = await advice.prepare({
        personaId: body.personaId,
        typeCode: body.typeCode,
        userMessage: body.message,
        history,
        partnerTypeCode: body.partnerTypeCode,
      });
    } catch (error) {
      if (error instanceof AdviceInputError) throw new ApiError("invalid_request");
      throw error;
    }
    fields.promptVersion = prepared.promptVersion;

    // 요청을 받을 때 세고, 답을 만들지 못하면 되돌린다 (P8)
    const taken = deps.usage.take({ deviceId: c.get("deviceId"), ip: clientIp(c, deps.clientIpHeader) });
    if (!taken.ok) {
      fields.limitScope = taken.scope;
      // 위기 안내는 한도보다 먼저다: 모델은 부르지 않고 고정 안내를 답으로 준다
      if (prepared.crisisFallback) {
        fields.providerId = "fallback";
        const fallback = prepared.crisisFallback;
        return streamSSE(c, async (stream) => {
          await stream.writeSSE({ event: "delta", data: JSON.stringify({ text: fallback }) });
          await stream.writeSSE({
            event: "done",
            data: JSON.stringify({
              safety: { crisis: true, resources: prepared.safety.resources },
              promptVersion: prepared.promptVersion,
              providerId: "fallback",
              finishReason: "stop",
            }),
          });
        });
      }
      const retryAfter = Math.max(1, Math.ceil((taken.retryAt.getTime() - deps.now().getTime()) / 1000));
      c.header("Retry-After", String(retryAfter));
      throw new ApiError("rate_limited", undefined, { scope: taken.scope, retryAt: taken.retryAt.toISOString() });
    }

    // 받는 쪽이 떠나면 제공자 호출도 끊는다
    const abort = new AbortController();
    const onClientGone = () => abort.abort();
    c.req.raw.signal.addEventListener("abort", onClientGone, { once: true });

    const events = advice.stream(prepared, { signal: abort.signal });
    // 첫 조각을 받은 뒤에 스트림을 연다. 그 전에 실패하면 JSON 오류(503)로 답할 수 있다.
    const first = await events.next();
    if (first.done) throw new Error("상담 스트림이 비어 있음");
    if (first.value.type === "error") {
      taken.refund();
      noteAttempts(fields, first.value.attempts);
      if (first.value.reason === "aborted") {
        fields.providerFailure = "aborted";
        return new Response(null, { status: 499 });
      }
      throw new ApiError("provider_unavailable");
    }

    const writeLog = c.get("holdLog")();
    c.header("X-Accel-Buffering", "no");
    return streamSSE(
      c,
      async (stream) => {
        stream.onAbort(onClientGone);
        try {
          let event: AdviceEvent = first.value;
          while (true) {
            if (event.type === "delta") {
              await stream.writeSSE({ event: "delta", data: JSON.stringify({ text: event.text }) });
            } else if (event.type === "done") {
              fields.providerId = event.providerId;
              fields.finishReason = event.finishReason;
              fields.inputTokens = event.usage?.inputTokens;
              fields.outputTokens = event.usage?.outputTokens;
              noteAttempts(fields, event.attempts);
              // 고정 안내로 답했으면 모델이 답한 것이 아니므로 세지 않는다
              if (event.providerId === "fallback") taken.refund();
              await stream.writeSSE({
                event: "done",
                data: JSON.stringify({
                  safety: publicSafety(event),
                  promptVersion: event.promptVersion,
                  providerId: event.providerId,
                  finishReason: event.finishReason,
                }),
              });
              break;
            } else {
              noteAttempts(fields, event.attempts);
              if (event.reason === "aborted") {
                fields.providerFailure = "aborted";
              } else {
                taken.refund();
                fields.errorCode = "provider_unavailable";
                await stream.writeSSE({
                  event: "error",
                  data: JSON.stringify({
                    error: { code: "provider_unavailable", message: ERRORS.provider_unavailable.message },
                    safety: publicSafety(event),
                  }),
                });
              }
              break;
            }
            const next = await events.next();
            if (next.done) break;
            event = next.value;
          }
        } finally {
          abort.abort();
          c.req.raw.signal.removeEventListener("abort", onClientGone);
          await events.return(undefined).catch(() => {});
          writeLog();
        }
      },
      async (_error, stream) => {
        // 쓰다가 난 예외: 설명은 내보내지 않는다
        fields.errorCode = "internal";
        await stream
          .writeSSE({
            event: "error",
            data: JSON.stringify({
              error: { code: "internal", message: ERRORS.internal.message },
              safety: { crisis: prepared.safety.crisis, resources: prepared.safety.resources },
            }),
          })
          .catch(() => {});
      },
    );
  });
}
