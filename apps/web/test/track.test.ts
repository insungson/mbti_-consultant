// 분석 이벤트 보내기(stage3_plan.md 3-4): 정의와 맞는 것만 보내고, 실패해도 조용하다.
import { describe, expect, test } from "bun:test";
import { ANALYTICS_EVENT_NAMES, toAnalyticsCount } from "@repo/core/analytics";
import { COUNSELORS, TYPE_CODES } from "../lib/content";
import { REPORT_SECTION_IDS } from "../lib/reportSections";
import { EVENTS_ENDPOINT, createTracker, type TrackEvents } from "../lib/track";

/** 화면이 보내는 모양 그대로의 예. 이벤트가 늘면 여기도 채워야 컴파일된다 */
const SAMPLES: { [E in keyof TrackEvents]: TrackEvents[E] } = {
  test_start: {},
  test_page_reached: { page: 10 },
  tiebreak_shown: { axes: 2 },
  test_complete: { typeCode: "INFP" },
  type_self_selected: { typeCode: "ESTJ" },
  report_section_view: { sectionId: "mirror" },
  share_click: { method: "copy" },
  chat_cta_click: { personaId: "career", sectionId: "finalCta" },
  chat_consent: { ageGroup: "under14" },
  chat_message_sent: { personaId: "growth" },
  crisis_card_shown: {},
  chat_error: { kind: "limit" },
};

function recorder(reply: () => Promise<{ ok: boolean; status: number }>) {
  const calls: { input: string; init: RequestInit }[] = [];
  const track = createTracker((input, init) => {
    calls.push({ input, init });
    return reply();
  });
  return { calls, track };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("이벤트 정의와 화면", () => {
  test("화면이 보내는 이벤트 12종이 서버가 받는 이름과 같다", () => {
    expect(Object.keys(SAMPLES)).toEqual([...ANALYTICS_EVENT_NAMES]);
    for (const [event, props] of Object.entries(SAMPLES)) expect([event, toAnalyticsCount(event, props) !== null]).toEqual([event, true]);
  });

  test("화면에 있는 유형 · 상담사 · 리포트 섹션 · 검사 쪽이 모두 받아들여진다", () => {
    for (const typeCode of TYPE_CODES) {
      expect(toAnalyticsCount("test_complete", { typeCode })).not.toBeNull();
      expect(toAnalyticsCount("type_self_selected", { typeCode })).not.toBeNull();
    }
    for (const { id: personaId } of COUNSELORS) {
      expect(toAnalyticsCount("chat_message_sent", { personaId })).not.toBeNull();
      for (const sectionId of REPORT_SECTION_IDS) expect(toAnalyticsCount("chat_cta_click", { personaId, sectionId })).not.toBeNull();
    }
    for (const sectionId of REPORT_SECTION_IDS) expect(toAnalyticsCount("report_section_view", { sectionId })).not.toBeNull();
  });
});

describe("보내기", () => {
  test("이름과 속성만 JSON 으로 보낸다. 쿠키 · 기기 id · 세션 토큰은 싣지 않는다", () => {
    const { calls, track } = recorder(async () => ({ ok: true, status: 204 }));
    track("test_page_reached", { page: 3 });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.input).toBe(EVENTS_ENDPOINT);
    expect(calls[0]!.init).toEqual({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "test_page_reached", props: { page: 3 } }),
      keepalive: true,
      credentials: "omit",
    });
  });

  test("보낼 곳이 없으면(서버에서 그릴 때) 아무것도 하지 않는다", () => {
    expect(() => createTracker(undefined)("test_start", {})).not.toThrow();
  });

  test.each([
    ["서버에 닿지 못함", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["서버가 없음 (502)", async () => ({ ok: false, status: 502 })],
    ["경로가 없음 (404)", async () => ({ ok: false, status: 404 })],
    ["너무 자주 보냄 (429)", async () => ({ ok: false, status: 429 })],
  ])("실패해도 던지지 않고, 그 화면에서는 더 보내지 않는다: %s", async (_label, reply) => {
    const { calls, track } = recorder(reply);
    expect(() => track("test_start", {})).not.toThrow();
    await settle();
    track("test_page_reached", { page: 1 });
    track("crisis_card_shown", {});
    expect(calls).toHaveLength(1);
  });

  test("보내는 함수가 바로 던져도 화면으로 올라오지 않는다", () => {
    const track = createTracker(() => {
      throw new Error("no fetch");
    });
    expect(() => track("test_start", {})).not.toThrow();
  });

  test("400 (정의와 어긋난 이벤트 하나)은 그 뒤의 이벤트를 막지 않는다", async () => {
    const { calls, track } = recorder(async () => ({ ok: false, status: 400 }));
    track("test_start", {});
    await settle();
    track("test_start", {});
    expect(calls).toHaveLength(2);
  });
});
