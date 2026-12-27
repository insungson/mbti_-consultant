// 분석 이벤트를 보낸다 (docs/plan/user_flow_spec.md §12, stage3_plan.md P7 · 3-4).
// 규칙: 이벤트 이름과 정해진 속성 값만. 응답 값 · 대화 내용 · 기기 id 는 넣지 않는다. 쿠키도 싣지 않는다.
// 서버는 날짜별 횟수만 센다(apps/api/src/events.ts). 받을 수 있는 이름과 값은 @repo/core/analytics 에 있다.
// 보내고 잊는다: 답을 기다리지 않고, 실패해도 화면은 그대로다(검사 · 리포트는 API 가 없어도 동작한다).
import type { AnalyticsEventName } from "@repo/core/analytics";

export type TrackEvents = {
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
} & Record<AnalyticsEventName, unknown>;

export const EVENTS_ENDPOINT = "/api/v1/events";

type Send = (input: string, init: RequestInit) => Promise<{ ok: boolean; status: number }>;

/**
 * @param send 보내는 함수(브라우저의 fetch). 없으면 아무것도 하지 않는다(서버에서 그릴 때)
 */
export function createTracker(send: Send | undefined) {
  // 서버에 닿지 못했거나 받지 않겠다고 하면 이 화면에서는 더 보내지 않는다(콘솔 · 서버에 실패가 쌓이지 않게).
  // 400 은 그 이벤트 하나가 정의와 어긋난 것이라 계속 보낸다.
  let stopped = false;
  return function track<E extends keyof TrackEvents>(event: E, props: TrackEvents[E]): void {
    if (!send || stopped) return;
    try {
      send(EVENTS_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event, props }),
        // 화면을 떠나는 중에도 끝까지 보낸다
        keepalive: true,
        credentials: "omit",
      }).then(
        (response) => {
          if (!response.ok && response.status !== 400) stopped = true;
        },
        () => {
          stopped = true;
        },
      );
    } catch {
      stopped = true;
    }
  };
}

export const track = createTracker(typeof window === "undefined" ? undefined : (input, init) => fetch(input, init));
