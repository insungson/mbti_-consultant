// 상담 API 호출 (계약: apps/api/openapi.json, docs/plan/stage2_plan.md §3)
// - 세션: 봇 확인 토큰(Turnstile)을 한 번 내고 세션 토큰을 받아 둔다. 만료됐으면(401) 다시 받아 한 번 더 보낸다.
// - 답변: SSE 를 읽어 글자를 이어 붙인다. 받다가 끊기면 받은 글자를 버리고 오류로 돌려준다(P11).
// - 위기: 서버가 알려 준 것에 더해 브라우저도 같은 감지를 한다. 서버에 닿지 못해도 crisis 가 참으로 온다(P4).
// 순수 모듈이다(저장소 · 화면 · 데이터 파일을 직접 읽지 않는다). 필요한 것은 모두 넣어 준다.
import { parseSSE } from "@repo/core/sse";
import type { ChatFailure } from "./chatErrors";
import { hasCrisisKeyword, readResources, type CrisisResource, type LocalSafety } from "./chatSafety";

export interface ChatRequest {
  personaId: "career" | "relationship" | "growth";
  typeCode: string;
  message: string;
  /** 끝난 주고받기의 최근 것 (lib/chatStorage.ts toHistory) */
  history: { role: "user" | "assistant"; content: string }[];
  /** 하랑에게만 */
  partnerTypeCode?: string;
}

export type ChatOutcome =
  | {
      status: "done";
      reply: string;
      /** 참이면 답변 아래에 위기 안내 카드를 띄운다 */
      crisis: boolean;
      resources: CrisisResource[];
      /** 최대 길이에서 잘린 답변 */
      cutShort: boolean;
    }
  | {
      status: "error";
      error: ChatFailure;
      /** 참이면 오류 안내와 함께 위기 안내 카드를 띄운다 */
      crisis: boolean;
      resources: CrisisResource[];
    }
  /** 보내는 쪽이 끊음 (화면을 떠남 등) */
  | { status: "aborted" };

export interface ChatClientDeps {
  /** 익명 기기 id (lib/chatStorage.ts getDeviceId) */
  deviceId: () => string;
  /** 봇 확인 토큰을 새로 받는다. 한 번만 쓸 수 있으므로 부를 때마다 새 토큰이어야 한다 */
  turnstileToken: (signal?: AbortSignal) => Promise<string>;
  /** 브라우저 쪽 위기 감지에 쓰는 키워드와 자원 (data/chat-display.json) */
  safety: LocalSafety;
  /** 기본: /api/v1 (같은 주소에서 받는다) */
  baseUrl?: string;
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
  /** 지금 시각(ms). 기본: Date.now */
  now?: () => number;
}

export interface SendOptions {
  signal?: AbortSignal;
  /** 글자가 올 때마다 지금까지 받은 답변 전체를 넘긴다 */
  onText?: (replySoFar: string) => void;
}

export interface ChatClient {
  send(request: ChatRequest, options?: SendOptions): Promise<ChatOutcome>;
}

/** 세션 토큰은 만료 조금 전부터 쓰지 않는다 */
const SESSION_MARGIN_MS = 30_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** `{ error: { code, … } }` 를 읽는다. 모양이 다르면 internal */
function readFailure(body: unknown): ChatFailure {
  const error = isRecord(body) ? body.error : undefined;
  if (!isRecord(error) || typeof error.code !== "string") return { code: "internal" };
  return {
    code: error.code,
    ...(typeof error.scope === "string" && { scope: error.scope }),
    ...(typeof error.retryAt === "string" && { retryAt: error.retryAt }),
    ...(typeof error.max === "number" && { max: error.max }),
  };
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

type SessionResult = { ok: true; token: string } | { ok: false; error: ChatFailure };

export function createChatClient(deps: ChatClientDeps): ChatClient {
  const doFetch = deps.fetch ?? ((input, init) => fetch(input, init));
  const base = deps.baseUrl ?? "/api/v1";
  const now = deps.now ?? Date.now;
  let session: { token: string; expiresAt: number; deviceId: string } | null = null;

  async function getSession(deviceId: string, signal?: AbortSignal): Promise<SessionResult> {
    if (session && session.deviceId === deviceId && now() < session.expiresAt - SESSION_MARGIN_MS) {
      return { ok: true, token: session.token };
    }
    session = null;
    let turnstileToken: string;
    try {
      turnstileToken = await deps.turnstileToken(signal);
    } catch (error) {
      if (signal?.aborted) throw error;
      return { ok: false, error: { code: "verification_unavailable" } };
    }
    const response = await doFetch(`${base}/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Device-Id": deviceId },
      body: JSON.stringify({ turnstileToken }),
      signal,
    });
    const body = await readJson(response);
    if (!response.ok) return { ok: false, error: readFailure(body) };
    const expiresAt = isRecord(body) && typeof body.expiresAt === "string" ? Date.parse(body.expiresAt) : NaN;
    if (!isRecord(body) || typeof body.sessionToken !== "string" || Number.isNaN(expiresAt)) {
      return { ok: false, error: { code: "internal" } };
    }
    session = { token: body.sessionToken, expiresAt, deviceId };
    return { ok: true, token: session.token };
  }

  async function send(request: ChatRequest, options: SendOptions = {}): Promise<ChatOutcome> {
    const outcome = await attempt(request, options);
    // 끊은 뒤에 난 오류는 오류가 아니다(끊으면 흐름이 조용히 닫히기도 한다). 다 받은 답변은 그대로 돌려준다
    return options.signal?.aborted && outcome.status === "error" ? { status: "aborted" } : outcome;
  }

  async function attempt(request: ChatRequest, options: SendOptions): Promise<ChatOutcome> {
    const { signal, onText } = options;
    const localCrisis = hasCrisisKeyword(request.message, deps.safety.keywords);

    /** 서버가 알려 준 것과 브라우저가 본 것 중 하나라도 위기면 위기다 */
    const safetyOf = (server?: unknown): { crisis: boolean; resources: CrisisResource[] } => {
      const fromServer = isRecord(server) ? server : {};
      const crisis = fromServer.crisis === true || localCrisis;
      const resources = readResources(fromServer.resources);
      return { crisis, resources: resources.length > 0 ? resources : crisis ? [...deps.safety.resources] : [] };
    };
    const failed = (error: ChatFailure, server?: unknown): ChatOutcome => ({ status: "error", error, ...safetyOf(server) });

    try {
      const deviceId = deps.deviceId();
      for (let round = 0; round < 2; round++) {
        const got = await getSession(deviceId, signal);
        if (!got.ok) return failed(got.error);

        const response = await doFetch(`${base}/chat`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "text/event-stream",
            "X-Device-Id": deviceId,
            "X-Session-Token": got.token,
          },
          body: JSON.stringify({
            personaId: request.personaId,
            typeCode: request.typeCode,
            message: request.message,
            ...(request.history.length > 0 && { history: request.history }),
            ...(request.partnerTypeCode !== undefined && { partnerTypeCode: request.partnerTypeCode }),
          }),
          signal,
        });

        const isStream = response.headers.get("content-type")?.includes("text/event-stream") ?? false;
        if (response.ok && isStream && response.body) {
          let reply = "";
          for await (const message of parseSSE(response.body)) {
            let data: unknown;
            try {
              data = JSON.parse(message.data);
            } catch {
              return failed({ code: "network" });
            }
            if (!isRecord(data)) continue;
            if (message.event === "delta") {
              if (typeof data.text !== "string") continue;
              reply += data.text;
              if (!signal?.aborted) onText?.(reply);
            } else if (message.event === "done") {
              if (reply.trim() === "") return failed({ code: "internal" }, data.safety);
              return { status: "done", reply, cutShort: data.finishReason === "length", ...safetyOf(data.safety) };
            } else if (message.event === "error") {
              // 받은 글자는 버린다
              return failed(readFailure(data), data.safety);
            }
            // 모르는 이벤트는 지나친다(계약은 더하기만 한다)
          }
          // done · error 없이 닫혔다 = 끊겼다
          return failed({ code: "network" });
        }

        const failure = response.ok ? { code: "internal" } : readFailure(await readJson(response));
        if (response.status === 401 && failure.code === "session_required") {
          // 세션이 만료됐다. 새로 받아 한 번만 더 보낸다
          session = null;
          if (round === 0) continue;
        }
        return failed(failure);
      }
      return failed({ code: "session_required" });
    } catch {
      if (signal?.aborted) return { status: "aborted" };
      return failed({ code: "network" });
    }
  }

  return { send };
}
