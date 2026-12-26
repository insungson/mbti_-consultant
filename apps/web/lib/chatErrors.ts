// 상담 오류 → 화면에서 어떻게 보일지 (docs/plan/user_flow_spec.md §10.5, stage2_plan.md §3 오류 표)
// 순수 함수다. 문구는 화면이 data/flow-copy.json 에서 kind 로 찾는다.

/** 서버가 준 오류(`{ error: { code, … } }`)나 브라우저가 만든 오류 */
export interface ChatFailure {
  /**
   * 서버 코드(invalid_request · message_too_long · session_required · rate_limited · provider_unavailable ·
   * verification_failed · verification_unavailable · internal …) 또는 브라우저가 만든 값:
   * network(서버에 닿지 못했거나 받다가 끊김)
   */
  code: string;
  /** rate_limited 일 때: 어느 한도인지 */
  scope?: string;
  /** rate_limited 일 때: 다시 쓸 수 있는 시각 (ISO 8601) */
  retryAt?: string;
  /** message_too_long 일 때: 보낼 수 있는 최대 글자 수 */
  max?: number;
}

export type ChatErrorKind =
  /** 연결이 잘 안 됨 → 보낸 글을 지우지 않고 [다시 보내기] */
  | "provider"
  /** 글이 너무 김 → 줄여서 다시 */
  | "tooLong"
  /** 오늘 몫을 다 씀 (기기 · 회선) → 내일 */
  | "dailyLimit"
  /** 너무 빨리 보냄 → 잠시 뒤 */
  | "burstLimit"
  /** 서비스 전체의 오늘 몫이 다 참 → retryAt 뒤 */
  | "globalLimit"
  /** 보내기 전의 봇 확인을 마치지 못함 (거절 · 확인 서버에 닿지 못함 · 위젯을 불러오지 못함) → 다시 보내기 */
  | "verification";

export interface ChatErrorView {
  kind: ChatErrorKind;
  /** 같은 글을 바로 다시 보낼 수 있는지 ([다시 보내기]) */
  canRetry: boolean;
  /** 분석 이벤트 chat_error 의 kind */
  trackKind: "provider" | "limit";
  retryAt?: string;
  max?: number;
}

/** 모르는 코드는 연결 문제처럼 다룬다(서버의 코드는 늘어날 수 있다) */
export function chatErrorView(failure: ChatFailure): ChatErrorView {
  if (failure.code === "message_too_long") {
    return { kind: "tooLong", canRetry: false, trackKind: "provider", ...(failure.max !== undefined && { max: failure.max }) };
  }
  if (failure.code === "rate_limited") {
    const retryAt = failure.retryAt !== undefined ? { retryAt: failure.retryAt } : {};
    if (failure.scope === "burst") return { kind: "burstLimit", canRetry: true, trackKind: "limit", ...retryAt };
    if (failure.scope === "global") return { kind: "globalLimit", canRetry: false, trackKind: "limit", ...retryAt };
    // device · ip · 모르는 값
    return { kind: "dailyLimit", canRetry: false, trackKind: "limit", ...retryAt };
  }
  if (failure.code === "verification_failed" || failure.code === "verification_unavailable") {
    return { kind: "verification", canRetry: true, trackKind: "provider" };
  }
  return { kind: "provider", canRetry: true, trackKind: "provider" };
}

/** 오류 안내 문구 (data/flow-copy.json chatErrors) */
export interface ChatErrorCopy {
  provider: string;
  tooLong: string;
  dailyLimit: string;
  burstLimit: string;
  globalLimit: string;
  globalLimitLater: string;
  verification: string;
}

/**
 * 다시 열리는 시각을 "오전 9시"처럼 적는다. 분이 0이 아니면 "오전 9:30". 읽을 수 없으면 null.
 * timeZone 을 주지 않으면 기기의 시간대를 쓴다.
 */
export function formatRetryTime(retryAt: string | undefined, timeZone?: string): string | null {
  if (retryAt === undefined) return null;
  const date = new Date(retryAt);
  if (Number.isNaN(date.getTime())) return null;
  const zone = timeZone !== undefined ? { timeZone } : {};
  const minute = new Intl.DateTimeFormat("en-US", { minute: "numeric", ...zone }).format(date);
  return new Intl.DateTimeFormat("ko-KR", {
    hour: "numeric",
    hour12: true,
    ...(minute !== "0" && { minute: "2-digit" }),
    ...zone,
  }).format(date);
}

/** 화면에 보일 오류 안내 한 줄. maxChars 는 서버가 최대 길이를 알려 주지 않았을 때 쓴다 */
export function chatErrorText(view: ChatErrorView, copy: ChatErrorCopy, maxChars: number, timeZone?: string): string {
  if (view.kind === "tooLong") return copy.tooLong.replace("{max}", String(view.max ?? maxChars));
  if (view.kind === "globalLimit") {
    const time = formatRetryTime(view.retryAt, timeZone);
    return time === null ? copy.globalLimitLater : copy.globalLimit.replace("{time}", time);
  }
  return copy[view.kind];
}
