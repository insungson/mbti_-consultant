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
  | "globalLimit";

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
  return { kind: "provider", canRetry: true, trackKind: "provider" };
}
