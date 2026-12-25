// 분석 이벤트 자리. 분석 도구는 3단계에서 정한다 — 그때 이 함수 안만 채운다.
// 규칙(docs/plan/user_flow_spec.md §12): 이벤트 이름과 최소 속성만. 응답 값 · 대화 내용은 넣지 않는다.

export interface TrackEvents {
  test_start: Record<string, never>;
  test_page_reached: { page: number };
  tiebreak_shown: { axes: number };
  test_complete: { typeCode: string };
  type_self_selected: { typeCode: string };
  report_section_view: { sectionId: string };
  share_click: { method: "share" | "copy" };
  chat_cta_click: { personaId: string; sectionId: string };
  chat_consent: { ageGroup: "14plus" | "under14" };
  chat_message_sent: { personaId: string };
  crisis_card_shown: Record<string, never>;
  chat_error: { kind: "provider" | "limit" };
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- 3단계에서 분석 도구로 보낸다
export function track<E extends keyof TrackEvents>(event: E, props: TrackEvents[E]): void {}
