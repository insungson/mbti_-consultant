// 요청 로그. 정해진 칸만 남긴다: 시각 · 경로 · 상태 · 걸린 시간 · 상담사 id · 제공자 id · 토큰 수 · 프롬프트 버전.
// 본문 · 주소의 쿼리 · 헤더 · 기기 id · IP · 오류 설명은 남기지 않는다 (architecture.md §3 원칙 4, stage2_plan.md P9).

/** 한 줄을 받아 쓰는 곳. 기본은 표준 출력이다 */
export type LogSink = (line: string) => void;

/** 처리하는 쪽이 채울 수 있는 칸. 여기 없는 것은 로그에 들어가지 않는다 */
export interface LogFields {
  errorCode?: string;
  /** 예상하지 못한 예외의 종류 (예: TypeError). 설명 문장은 남기지 않는다 */
  errorName?: string;
  /** 예외가 난 자리 (파일:줄) */
  errorAt?: string;
  personaId?: string;
  providerId?: string;
  promptVersion?: string;
  inputTokens?: number;
  outputTokens?: number;
  /** stop: 다 말함 / length: 최대 길이에서 잘림 */
  finishReason?: string;
  /** 제공자 호출이 어떻게 실패했는지 (timeout · http · network · empty · stream · skipped · aborted) */
  providerFailure?: string;
  /** 제공자가 준 HTTP 상태 (providerFailure 가 http 일 때) */
  providerStatus?: number;
  /** 한도에 걸렸을 때 어느 한도인지 (device · ip · global · burst) */
  limitScope?: string;
  /** 봇 확인은 통과했는데 우리가 막은 까닭 (hostname: 우리 주소에서 푼 토큰이 아님). 받은 주소는 남기지 않는다 */
  verifyFailure?: string;
}

export interface RequestLog extends LogFields {
  time: string;
  requestId: string;
  method: string;
  /** 등록한 경로 모양. 실제 주소가 아니다 */
  route: string;
  status: number;
  durationMs: number;
}

const TEXT_KEYS = [
  "time",
  "requestId",
  "method",
  "route",
  "errorCode",
  "errorName",
  "errorAt",
  "personaId",
  "providerId",
  "promptVersion",
  "finishReason",
  "providerFailure",
  "limitScope",
  "verifyFailure",
] as const;
const NUMBER_KEYS = ["status", "durationMs", "inputTokens", "outputTokens", "providerStatus"] as const;

/** 식별자 · 경로 모양 · 시각에 쓰이는 글자만. 문장(공백 · 한글)은 통과하지 못한다 */
const SAFE_TEXT = /^[A-Za-z0-9_.:@/*{}()-]{1,80}$/;

/**
 * 로그 한 줄(JSON)을 만든다. 정해진 칸만 옮기고, 글자 칸은 식별자 모양일 때만 받는다.
 * 실수로 문장을 넘겨도 로그에 남지 않게 하는 마지막 그물이다.
 */
export function formatRequestLog(entry: RequestLog): string {
  const source = entry as unknown as Record<string, unknown>;
  const out: Record<string, string | number> = {};
  for (const key of TEXT_KEYS) {
    const value = source[key];
    if (value === undefined) continue;
    out[key] = typeof value === "string" && SAFE_TEXT.test(value) ? value : "(invalid)";
  }
  for (const key of NUMBER_KEYS) {
    const value = source[key];
    if (value === undefined) continue;
    out[key] = typeof value === "number" && Number.isFinite(value) ? value : -1;
  }
  return JSON.stringify(out);
}

/** 예외에서 종류와 자리만 꺼낸다. 설명 문장에는 요청 내용이 섞일 수 있어 버린다 */
export function describeError(error: unknown): Pick<LogFields, "errorName" | "errorAt"> {
  if (!(error instanceof Error)) return { errorName: "NonError" };
  const frame = /([\w.-]+\.(?:ts|tsx|js|mjs)):(\d+):\d+/.exec(error.stack ?? "");
  return {
    errorName: error.constructor.name,
    errorAt: frame ? `${frame[1]}:${frame[2]}` : undefined,
  };
}
