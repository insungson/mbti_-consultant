// 무료 AI 모델 폴백 체인 클라이언트.
// priority 순서대로 OpenAI 호환 /chat/completions 를 호출하고,
// failoverOn 에 해당하는 오류면 다음 제공자로 넘어간다.
// 의존성 없음: 전역 fetch(Node 18+/엣지/브라우저 서버런타임) 사용.

import { parseSSE } from "../sse";
import type {
  ChatMessage,
  ChatResult,
  ProviderAttempt,
  ProviderConfig,
  ProvidersFile,
  TokenUsage,
} from "./types";

export type Env = Record<string, string | undefined>;

function processEnv(): Env {
  return (globalThis as { process?: { env?: Env } }).process?.env ?? {};
}

/** 환경변수에서 API 키를 읽는다. 브라우저에 노출 금지(서버에서만 호출할 것). */
function readApiKey(envName: string, env: Env = processEnv()): string {
  return env[envName]?.trim() ?? "";
}

const ENV_PLACEHOLDER = /\{([A-Z][A-Z0-9_]*)\}/g;

/** baseURL 의 {환경변수_이름} 을 값으로 바꾼다. 값이 없으면 null */
function resolveBaseURL(provider: ProviderConfig, env: Env = processEnv()): string | null {
  let missing = false;
  const url = provider.baseURL.replace(ENV_PLACEHOLDER, (_, name: string) => {
    const value = env[name]?.trim();
    if (!value) missing = true;
    return encodeURIComponent(value ?? "");
  });
  return missing ? null : url;
}

/** 켜 둔 제공자를 부르는 데 필요한 환경변수 이름 (키 + 주소에 들어가는 값) */
export function requiredEnvNames(providersFile: ProvidersFile): string[] {
  const names = new Set<string>();
  for (const provider of providersFile.providers) {
    if (!provider.enabled) continue;
    for (const match of provider.baseURL.matchAll(ENV_PLACEHOLDER)) names.add(match[1]!);
    names.add(provider.apiKeyEnv);
  }
  return [...names];
}

/**
 * 제공자에게 보내는 요청 본문. 평가 연결 명령(scripts/eval_bridge_openai.py)과 같은 값을 보낸다:
 * model · messages · temperature · max_tokens + extraBody. 스트리밍일 때만 stream 칸이 더해진다.
 */
export function buildRequestBody(
  provider: ProviderConfig,
  messages: ChatMessage[],
  request: ProvidersFile["request"],
  stream: boolean
): Record<string, unknown> {
  return {
    model: provider.model,
    messages,
    temperature: request.temperature,
    max_tokens: request.maxTokens,
    ...(provider.extraBody ?? {}),
    // 토큰 수는 마지막 조각에 실려 온다. 답변 내용에는 영향이 없다.
    ...(stream ? { stream: true, stream_options: { include_usage: true } } : {}),
  };
}

/** 이 오류가 폴백 대상인지 판단 */
function shouldFailover(
  config: ProvidersFile["failoverOn"],
  status: number | null,
  message: string
): boolean {
  if (status != null && config.statusCodes.includes(status)) return true;
  const lower = message.toLowerCase();
  return config.errorKeywords.some((kw) => lower.includes(kw.toLowerCase()));
}

/** 단일 제공자 호출. 성공 시 응답 텍스트 반환, 실패 시 throw. */
async function callProvider(
  provider: ProviderConfig,
  baseURL: string,
  apiKey: string,
  messages: ChatMessage[],
  request: ProvidersFile["request"]
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), request.timeoutMs);

  try {
    const res = await fetch(`${baseURL}${request.path}`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        ...(provider.extraHeaders ?? {}),
      },
      body: JSON.stringify(buildRequestBody(provider, messages, request, false)),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const err = new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
      (err as Error & { status?: number }).status = res.status;
      throw err;
    }

    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) throw new Error("빈 응답(choices 없음)");
    return content;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 폴백 체인 실행. enabled && 키 보유 제공자를 priority 순으로 시도.
 * - 키 없는 제공자: skip
 * - failoverOn 해당 오류: 다음 제공자로
 * - 그 외 오류: 그래도 다음 제공자로 시도하되 attempts 에 기록(견고성 우선)
 * 모두 실패하면 마지막 오류와 함께 throw.
 */
export async function chatWithFailover(
  messages: ChatMessage[],
  providersFile: ProvidersFile
): Promise<ChatResult> {
  const ordered = [...providersFile.providers]
    .filter((p) => p.enabled)
    .sort((a, b) => a.priority - b.priority);

  const attempts: ChatResult["attempts"] = [];
  let lastError = "";

  for (const provider of ordered) {
    const apiKey = readApiKey(provider.apiKeyEnv);
    const baseURL = resolveBaseURL(provider);
    if (!apiKey || !baseURL) {
      attempts.push({ providerId: provider.id, skipped: true, error: `${provider.apiKeyEnv} 또는 주소의 환경변수 미설정` });
      continue;
    }

    try {
      const content = await callProvider(provider, baseURL, apiKey, messages, providersFile.request);
      attempts.push({ providerId: provider.id });
      return { content, providerId: provider.id, model: provider.model, attempts };
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const status = (e as { status?: number }).status ?? null;
      lastError = message;
      attempts.push({ providerId: provider.id, error: message });
      // 폴백 대상이면 조용히 다음으로. 아니면 로깅 후에도 다음 제공자를 시도(가용성 우선).
      if (!shouldFailover(providersFile.failoverOn, status, message)) {
        // 비폴백 오류도 일단 다음 제공자로 넘어가되, 마지막에 종합 보고.
        continue;
      }
      continue;
    }
  }

  throw new Error(
    `모든 AI 제공자 호출 실패. 마지막 오류: ${lastError || "사용 가능한 제공자 없음(키 미설정)"}. ` +
      `시도: ${JSON.stringify(attempts)}`
  );
}

// ---------------------------------------------------------------------------
// 스트리밍
// ---------------------------------------------------------------------------

export type ChatStreamEvent =
  | { type: "delta"; text: string }
  | { type: "end"; providerId: string; model: string; finishReason: string; usage?: TokenUsage };

export interface StreamOptions {
  /** 받는 쪽이 끊으면(화면을 떠남) 제공자 호출도 끊는다 */
  signal?: AbortSignal;
  /** 테스트에서 바꿔 끼운다 */
  fetch?: typeof fetch;
  env?: Env;
}

/** 제공자가 답을 끝내지 못했다. 설명에는 요청 · 응답 내용을 담지 않는다 */
export class ProviderError extends Error {
  constructor(
    readonly attempts: ProviderAttempt[],
    /** 글자가 하나라도 나간 뒤에 끊겼는지 */
    readonly started: boolean,
    /** 받는 쪽이 끊어서 멈춘 것인지 */
    readonly aborted: boolean
  ) {
    super(aborted ? "받는 쪽이 연결을 끊음" : started ? "답변을 받다가 끊김" : "제공자 호출 실패");
    this.name = "ProviderError";
  }
}

interface StreamChunk {
  choices?: { delta?: { content?: unknown }; finish_reason?: string | null }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
}

/** 한 제공자의 스트림을 연다. 실패하면 ProviderAttempt 를 던진다 */
async function* streamProvider(
  provider: ProviderConfig,
  baseURL: string,
  apiKey: string,
  messages: ChatMessage[],
  request: ProvidersFile["request"],
  opts: StreamOptions
): AsyncGenerator<ChatStreamEvent> {
  const firstTokenMs = request.stream?.firstTokenTimeoutMs ?? request.timeoutMs;
  const totalMs = request.stream?.totalTimeoutMs ?? request.timeoutMs;
  const controller = new AbortController();
  let timedOut = false;
  const expire = () => {
    timedOut = true;
    controller.abort();
  };
  const onOuterAbort = () => controller.abort();
  if (opts.signal?.aborted) controller.abort();
  opts.signal?.addEventListener("abort", onOuterAbort, { once: true });
  let firstTimer: ReturnType<typeof setTimeout> | undefined = setTimeout(expire, firstTokenMs);
  const totalTimer = setTimeout(expire, totalMs);
  const fail = (failure: NonNullable<ProviderAttempt["failure"]>, status?: number): ProviderAttempt => ({
    providerId: provider.id,
    failure: timedOut ? "timeout" : failure,
    ...(status === undefined ? {} : { status }),
  });

  try {
    let res: Response;
    try {
      res = await (opts.fetch ?? fetch)(`${baseURL}${request.path}`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
          Authorization: `Bearer ${apiKey}`,
          ...(provider.extraHeaders ?? {}),
        },
        body: JSON.stringify(buildRequestBody(provider, messages, request, true)),
      });
    } catch {
      throw fail("network");
    }
    if (!res.ok || !res.body) {
      await res.body?.cancel().catch(() => {});
      throw fail("http", res.status);
    }

    let finishReason = "";
    let usage: TokenUsage | undefined;
    let sent = false;
    let sawDone = false;
    try {
      for await (const message of parseSSE(res.body)) {
        if (message.data === "[DONE]") {
          sawDone = true;
          break;
        }
        let chunk: StreamChunk;
        try {
          chunk = JSON.parse(message.data) as StreamChunk;
        } catch {
          continue;
        }
        if (chunk.usage) {
          usage = { inputTokens: chunk.usage.prompt_tokens, outputTokens: chunk.usage.completion_tokens };
        }
        const choice = chunk.choices?.[0];
        if (choice?.finish_reason) finishReason = choice.finish_reason;
        // 답변 글자만 받는다. 생각 내용(reasoning_content 등)은 내보내지 않는다.
        const text = choice?.delta?.content;
        if (typeof text === "string" && text.length > 0) {
          if (!sent) {
            sent = true;
            clearTimeout(firstTimer);
            firstTimer = undefined;
          }
          yield { type: "delta", text };
        }
      }
    } catch (error) {
      if (isAttempt(error)) throw error;
      throw fail(sent ? "stream" : "network");
    }
    if (!sent) throw fail("empty");
    // 끝 표시([DONE] 이나 finish_reason)가 없이 닫혔으면 끊긴 것이다.
    if (!sawDone && !finishReason) throw fail("stream");
    yield { type: "end", providerId: provider.id, model: provider.model, finishReason: finishReason || "stop", usage };
  } finally {
    clearTimeout(firstTimer);
    clearTimeout(totalTimer);
    opts.signal?.removeEventListener("abort", onOuterAbort);
    controller.abort();
  }
}

function isAttempt(value: unknown): value is ProviderAttempt {
  return typeof value === "object" && value !== null && "providerId" in value && !(value instanceof Error);
}

/**
 * 스트리밍 폴백 체인. enabled 제공자를 priority 순으로 시도한다.
 * 첫 글자가 나가기 전에 실패하면 다음 제공자로 넘어가고, 나간 뒤에 끊기면 거기서 멈춘다
 * (이미 보낸 글자를 되돌릴 수 없다). 끝내지 못하면 ProviderError 를 던진다.
 */
export async function* streamWithFailover(
  messages: ChatMessage[],
  providersFile: ProvidersFile,
  opts: StreamOptions = {}
): AsyncGenerator<ChatStreamEvent> {
  const ordered = [...providersFile.providers]
    .filter((p) => p.enabled)
    .sort((a, b) => a.priority - b.priority);
  const attempts: ProviderAttempt[] = [];

  for (const provider of ordered) {
    if (opts.signal?.aborted) throw new ProviderError(attempts, false, true);
    const apiKey = readApiKey(provider.apiKeyEnv, opts.env);
    const baseURL = resolveBaseURL(provider, opts.env);
    if (!apiKey || !baseURL) {
      attempts.push({ providerId: provider.id, failure: "skipped" });
      continue;
    }

    let started = false;
    try {
      for await (const event of streamProvider(provider, baseURL, apiKey, messages, providersFile.request, opts)) {
        if (event.type === "delta") started = true;
        yield event;
      }
      return;
    } catch (error) {
      if (!isAttempt(error)) throw error;
      attempts.push(error);
      if (opts.signal?.aborted) throw new ProviderError(attempts, started, true);
      if (started) throw new ProviderError(attempts, true, false);
    }
  }

  throw new ProviderError(attempts, false, false);
}
