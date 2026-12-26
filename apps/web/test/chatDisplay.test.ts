// 화면용 상담 데이터(data/chat-display.json)가 원본에서 만든 것과 같은지, 화면이 쓸 수 있는 모양인지.
// (docs/plan/stage2_plan.md 2-4, P4 · P5 · P6)
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { detectCrisis } from "@repo/core/chatbot/safety";
import { buildChatDisplay, renderChatDisplay, type PromptsSource } from "../../../scripts/build_chat_display";
import {
  CHAT_DISCLAIMER,
  CHAT_LIMITS,
  CRISIS_RESOURCES,
  LOCAL_SAFETY,
  findResource,
  getPersonaDisplay,
} from "../lib/chatDisplay";
import { actionHref, hasCrisisKeyword, readResources } from "../lib/chatSafety";
import { PERSONA_IDS } from "../lib/chatStorage";
import { COUNSELORS, TYPE_CODES, fill, flowCopy, getFlower, reportSections } from "../lib/content";

const DATA = join(import.meta.dir, "..", "..", "..", "data");
const read = (name: string) => readFileSync(join(DATA, name), "utf-8");
const prompts = JSON.parse(read("chatbot-prompts.json")) as PromptsSource & {
  shared: { crisisProtocol: { fallbackMessage: string } };
  personas: Record<string, { systemPrompt: string }>;
};

describe("data/chat-display.json", () => {
  test("원본(상담 프롬프트 파일)에서 만든 것과 글자까지 같다", () => {
    expect(read("chat-display.json")).toBe(renderChatDisplay(buildChatDisplay(prompts)));
  });

  test("프롬프트 본문은 옮기지 않는다", () => {
    const text = read("chat-display.json");
    for (const persona of Object.values(prompts.personas)) {
      expect(text).not.toContain(persona.systemPrompt.slice(0, 40));
    }
    for (const key of ["systemPrompt", "guardrails", "exampleDialogue", "finalChecklist", "forbidden", "responseRules"]) {
      expect(text).not.toContain(`"${key}"`);
    }
    expect(Object.keys(JSON.parse(text)).sort()).toEqual(["_meta", "crisis", "disclaimer", "personas"]);
  });

  test("상담사 셋이 모두 있고 화면의 순서와 같다", () => {
    const ids = COUNSELORS.map((c) => c.id);
    expect([...PERSONA_IDS]).toEqual(ids);
    expect(Object.keys(JSON.parse(read("chat-display.json")).personas)).toEqual(ids);
    for (const id of ids) {
      const display = getPersonaDisplay(id);
      expect(display.starterQuestions).toHaveLength(4);
      expect(display.greeting.length).toBeGreaterThan(10);
    }
  });

  test("리포트의 상담 카드가 가리키는 추천 질문이 있다", () => {
    const cards = reportSections.sections.flatMap((section) => ("cta" in section && section.cta ? [section.cta] : []));
    expect(cards.length).toBeGreaterThan(0);
    for (const cta of cards as { personaId: (typeof PERSONA_IDS)[number]; starterIndex: number }[]) {
      expect(getPersonaDisplay(cta.personaId).starterQuestions[cta.starterIndex], JSON.stringify(cta)).toBeString();
    }
  });

  test("인사말의 {nickname} 자리는 꽃 이름으로 채워진다 (남는 자리 없음)", () => {
    for (const id of PERSONA_IDS) {
      for (const code of TYPE_CODES) {
        const greeting = fill(getPersonaDisplay(id).greeting, { nickname: getFlower(code).name });
        expect(greeting).not.toMatch(/[{}]/);
      }
    }
    expect(fill(getPersonaDisplay("career").greeting, { nickname: getFlower("INFP").name })).toContain(
      `${getFlower("INFP").name} 유형`,
    );
  });

  test("면책 한 줄과 길이 · 이력 제한이 원본과 같다", () => {
    expect(CHAT_DISCLAIMER).toBe(prompts.shared.disclaimer);
    const limits = JSON.parse(read("chat-limits.json"));
    expect(CHAT_LIMITS).toEqual({
      maxChars: limits.message.maxChars,
      history: { maxMessages: limits.history.maxMessages, maxCharsPerMessage: limits.history.maxCharsPerMessage },
    });
    expect(fill(flowCopy.chatErrors.tooLong, { max: CHAT_LIMITS.maxChars })).toBe("500자까지 보낼 수 있어요.");
  });
});

describe("상담 자원 (위기 안내 카드 · 도움받을 곳)", () => {
  test("번호마다 바로 연결되는 주소가 있다 (user_flow_spec §10.3)", () => {
    const hrefs = CRISIS_RESOURCES.flatMap((resource) => (resource.actions ?? []).map((action) => actionHref(action)));
    expect(hrefs).toEqual(["tel:109", "tel:15770199", "tel:1388", "sms:1388", "tel:1366", "tel:112", "tel:119"]);
    for (const resource of CRISIS_RESOURCES) expect(resource.actions?.length, resource.name).toBeGreaterThan(0);
  });

  test("전화 · 문자가 아니거나 숫자가 아닌 값은 주소로 만들지 않는다", () => {
    expect(actionHref({ type: "tel", value: "1388", label: "전화" })).toBe("tel:1388");
    for (const action of [
      { type: "javascript", value: "1388", label: "x" },
      { type: "https", value: "example.com", label: "x" },
      { type: "tel", value: "1388;ext=1", label: "x" },
      { type: "tel", value: "", label: "x" },
      { type: "sms", value: "1388?body=hi", label: "x" },
      { type: "tel", value: "1577-0199", label: "x" },
    ]) {
      expect(actionHref(action), JSON.stringify(action)).toBeNull();
    }
  });

  test("만 14세 미만 화면이 안내하는 곳이 목록에 있다", () => {
    const youth = findResource(flowCopy.under14.resourceName);
    expect(youth?.actions?.map(actionHref)).toEqual(["tel:1388", "sms:1388"]);
    expect(findResource("없는 곳")).toBeUndefined();
  });

  test("서버가 준 자원 목록: 같은 모양으로 읽고, 모양이 다른 항목은 버린다", () => {
    expect(readResources(JSON.parse(JSON.stringify(CRISIS_RESOURCES)))).toEqual(CRISIS_RESOURCES);
    expect(readResources(undefined)).toEqual([]);
    expect(readResources("109")).toEqual([]);
    expect(
      readResources([null, { name: "이름만" }, { name: "곳", contact: "109", actions: [{ type: "tel" }, { type: "tel", value: "109", label: "전화" }] }]),
    ).toEqual([{ name: "곳", contact: "109", use: "", actions: [{ type: "tel", value: "109", label: "전화" }] }]);
  });
});

describe("브라우저 쪽 위기 감지 (P4)", () => {
  const { keywords } = prompts.shared.crisisProtocol;

  test("서버와 같은 키워드를 쓴다", () => {
    expect([...LOCAL_SAFETY.keywords]).toEqual(keywords);
    expect(LOCAL_SAFETY.resources).toEqual(prompts.shared.crisisProtocol.resources);
  });

  test("키워드마다 서버와 같은 결과다 (띄어쓰기를 바꿔도)", () => {
    for (const keyword of keywords) {
      for (const text of [`요즘 ${keyword} 생각이 들어요`, [...keyword].join(" "), keyword.replace(/\s+/g, "")]) {
        expect(hasCrisisKeyword(text, LOCAL_SAFETY.keywords), text).toBe(true);
        expect(detectCrisis(text, keywords).length > 0, text).toBe(true);
      }
    }
  });

  test("추천 질문과 평범한 고민에는 걸리지 않는다", () => {
    const ordinary = [
      ...PERSONA_IDS.flatMap((id) => getPersonaDisplay(id).starterQuestions),
      "요즘 잠이 잘 안 와요.",
      "팀장님이랑 말이 안 통해서 답답해요.",
      "",
    ];
    for (const text of ordinary) expect(hasCrisisKeyword(text, LOCAL_SAFETY.keywords), text).toBe(false);
  });
});
