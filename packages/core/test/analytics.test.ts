// 분석 이벤트 정의(stage3_plan.md 3-4): 정의에 적힌 값만 통과하고, 그 값들이 데이터 파일과 맞는다.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ANALYTICS_EVENTS, ANALYTICS_EVENT_NAMES, allAnalyticsCounts, toAnalyticsCount, type AnalyticsCount } from "../src/analytics";

const DATA = join(import.meta.dir, "..", "..", "..", "data");
const json = <T>(name: string) => JSON.parse(readFileSync(join(DATA, name), "utf-8")) as T;

describe("이벤트 정의", () => {
  test("이벤트는 user_flow_spec.md §12 의 12종이다", () => {
    expect(ANALYTICS_EVENT_NAMES).toEqual([
      "test_start", "test_page_reached", "tiebreak_shown", "test_complete", "type_self_selected", "report_section_view",
      "share_click", "chat_cta_click", "chat_consent", "chat_message_sent", "crisis_card_shown", "chat_error",
    ]);
  });

  test("속성 값이 데이터 파일과 같다(유형 · 상담사 · 리포트 섹션 · 검사 쪽 · 동점 축)", () => {
    const typeCodes = Object.keys(json<{ profiles: Record<string, unknown> }>("profiles.json").profiles).sort();
    const personaIds = Object.keys(json<{ personas: Record<string, unknown> }>("chatbot-prompts.json").personas).sort();
    const sectionIds = json<{ sections: { id: string }[] }>("report-sections.json").sections.map((section) => section.id);
    const questions = json<{ presentation: { perPage: number; order: unknown[] }; tieBreakers: unknown[] }>("questions.json");
    const pages = Math.ceil(questions.presentation.order.length / questions.presentation.perPage);
    const numbers = (count: number) => Array.from({ length: count }, (_, i) => String(i + 1));
    const values = (list: readonly string[]): string[] => [...list];

    expect(values(ANALYTICS_EVENTS.test_complete.typeCode).sort()).toEqual(typeCodes);
    expect(values(ANALYTICS_EVENTS.type_self_selected.typeCode).sort()).toEqual(typeCodes);
    expect(values(ANALYTICS_EVENTS.chat_message_sent.personaId).sort()).toEqual(personaIds);
    expect(values(ANALYTICS_EVENTS.chat_cta_click.personaId).sort()).toEqual(personaIds);
    expect(values(ANALYTICS_EVENTS.report_section_view.sectionId)).toEqual(sectionIds);
    expect(values(ANALYTICS_EVENTS.chat_cta_click.sectionId)).toEqual(sectionIds);
    expect(values(ANALYTICS_EVENTS.test_page_reached.page)).toEqual(numbers(pages));
    expect(values(ANALYTICS_EVENTS.tiebreak_shown.axes)).toEqual(numbers(questions.tieBreakers.length));
  });

  test("모든 값은 짧은 식별자 모양이다(문장이 들어갈 자리가 없다)", () => {
    for (const { event, props } of allAnalyticsCounts()) {
      expect(event).toMatch(/^[a-z_]{1,40}$/);
      expect(props).toMatch(/^[A-Za-z0-9=&]{0,60}$/);
    }
  });

  test("세어 둘 수 있는 칸의 수가 정해져 있다", () => {
    const all = allAnalyticsCounts();
    expect(new Set(all.map(({ event, props }) => `${event}?${props}`)).size).toBe(all.length);
    // 1 + 10 + 4 + 16 + 16 + 13 + 2 + 3×13 + 2 + 3 + 1 + 2
    expect(all).toHaveLength(109);
  });
});

describe("받은 이벤트 확인", () => {
  test("정의와 맞으면 세어 둘 칸으로 바꾼다", () => {
    expect(toAnalyticsCount("test_start", {})).toEqual({ event: "test_start", props: "" });
    expect(toAnalyticsCount("test_start", undefined)).toEqual({ event: "test_start", props: "" });
    expect(toAnalyticsCount("test_page_reached", { page: 3 })).toEqual({ event: "test_page_reached", props: "page=3" });
    expect(toAnalyticsCount("test_page_reached", { page: "3" })).toEqual({ event: "test_page_reached", props: "page=3" });
    expect(toAnalyticsCount("test_complete", { typeCode: "INFP" })).toEqual({ event: "test_complete", props: "typeCode=INFP" });
  });

  test("속성은 보낸 순서와 상관없이 정해진 순서로 잇는다", () => {
    const expected: AnalyticsCount = { event: "chat_cta_click", props: "personaId=career&sectionId=careers" };
    expect(toAnalyticsCount("chat_cta_click", { personaId: "career", sectionId: "careers" })).toEqual(expected);
    expect(toAnalyticsCount("chat_cta_click", { sectionId: "careers", personaId: "career" })).toEqual(expected);
  });

  test.each([
    ["모르는 이름", "page_view", {}],
    ["이름이 글이 아님", 3, {}],
    ["객체의 기본 속성 이름", "constructor", {}],
    ["객체의 기본 속성 이름 2", "__proto__", {}],
    ["속성이 빠짐", "test_page_reached", {}],
    ["속성이 남음", "test_start", { page: 1 }],
    ["속성이 하나 더 있음", "test_complete", { typeCode: "INFP", note: "x" }],
    ["다른 속성 이름", "test_complete", { type: "INFP" }],
    ["목록에 없는 값", "test_complete", { typeCode: "ABCD" }],
    ["소문자 유형", "test_complete", { typeCode: "infp" }],
    ["범위를 넘는 쪽", "test_page_reached", { page: 11 }],
    ["0쪽", "test_page_reached", { page: 0 }],
    ["소수", "test_page_reached", { page: 1.5 }],
    ["사람이 쓴 글", "chat_message_sent", { personaId: "요즘 너무 힘들어요" }],
    ["값이 객체", "chat_message_sent", { personaId: { id: "career" } }],
    ["값이 배열", "chat_message_sent", { personaId: ["career"] }],
    ["속성이 배열", "test_start", []],
    ["속성이 글", "test_start", "x"],
    ["참 · 거짓", "share_click", { method: true }],
  ])("어긋나면 세지 않는다: %s", (_label, event, props) => {
    expect(toAnalyticsCount(event, props)).toBeNull();
  });
});
