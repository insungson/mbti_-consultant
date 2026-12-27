// 개인정보 안내 본문(stage3_plan.md 3-5): 문장이 코드 · 데이터와 어긋나지 않는지, 말투 규칙을 지키는지.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import privacyJson from "../../../data/privacy.json";
import chatLimits from "../../../data/chat-limits.json";
import { flowCopy } from "../lib/content";
import { privacy } from "../lib/privacy";
import { STORAGE_KEYS } from "../lib/storage";

const ROOT = join(import.meta.dir, "..", "..", "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf-8");

const allItems = [...privacy.summary.items, ...privacy.sections.flatMap((section) => section.items)];
const allEntries = privacy.sections.flatMap((section) => section.entries ?? []);
const allTexts = [
  privacy.title, privacy.updated, privacy.draftNotice, privacy.summary.title,
  ...allItems.map((item) => item.text),
  ...privacy.sections.flatMap((section) => [section.title, section.lead ?? ""]),
  ...allEntries.flatMap((entry) => [entry.what, entry.why, entry.remove]),
  privacyJson.contact.title, privacyJson.contact.body,
];

describe("본문의 모양", () => {
  test("문장마다 이름(id)이 있고 겹치지 않는다(사실 확인표와 짝짓는다)", () => {
    const ids = [...allItems.map((item) => item.id), ...allEntries.map((entry) => entry.id)];
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z]+-[a-z0-9]+$/);
  });

  test("사실 확인표에 모든 문장의 줄이 있고, 표에만 있는 줄이 없다", () => {
    const review = read("docs/plan/privacy_review.md");
    const inTable = [...review.matchAll(/^\| `([a-z]+-[a-z0-9]+)` \|/gm)].map((match) => match[1]!).sort();
    const ids = [...allItems.map((item) => item.id), ...allEntries.map((entry) => entry.id)].sort();
    expect(inTable).toEqual(ids);
  });

  test("채워 넣는 자리가 남아 있지 않다", () => {
    for (const text of allTexts) expect(text).not.toMatch(/[{}]/);
  });

  test("말투: 해요체, '당신' · 상표를 쓰지 않는다", () => {
    for (const text of allTexts) {
      expect(text).not.toMatch(/당신|mbti/i);
      expect(text).not.toMatch(/(습니다|입니다|합니다|됩니다)[. ]?/);
    }
    for (const item of allItems) expect([item.id, /요\.$/.test(item.text)]).toEqual([item.id, true]);
  });
});

describe("본문과 코드 · 데이터", () => {
  test("기기에 저장되는 것의 목록이 실제 저장 키와 같다", () => {
    const documented = allEntries.map((entry) => entry.storageKey).sort();
    const chatKeys = [STORAGE_KEYS.chatCareer, STORAGE_KEYS.chatRelationship, STORAGE_KEYS.chatGrowth];
    for (const key of chatKeys) expect(key.startsWith("ptype.chat.")).toBe(true);
    const actual = [
      ...Object.values(STORAGE_KEYS).filter((key) => !(chatKeys as string[]).includes(key)),
      "ptype.chat.*",
      "ptype.testSession",
    ].sort();
    expect(documented).toEqual(actual);
    // 코드에 다른 키가 생기지 않았는지: 저장소를 직접 부르는 곳은 storage.ts 뿐이다
    expect(read("apps/web/lib/storage.ts")).toContain('"ptype.testSession"');
  });

  test("수치는 한도 파일 · 배포 설정에서 온다", () => {
    const text = (id: string) => allItems.find((item) => item.id === id)!.text;
    expect(text("chat-1")).toContain(`메시지 ${chatLimits.history.maxMessages}개까지`);
    expect(text("bot-4")).toContain(`${chatLimits.session.ttlSeconds / 60}분`);
    const logDays = /PTYPE_LOG_DAYS:=(\d+)/.exec(read("deploy/config.sh"))![1];
    expect(String(privacyJson.facts.logRetentionDays)).toBe(logDays!);
    expect(text("server-1")).toContain(`${logDays}일이 지나면`);
  });

  test("버튼 이름은 화면의 것과 같다", () => {
    const text = allEntries.map((entry) => entry.remove).join(" ") + allItems.map((item) => item.text).join(" ");
    for (const label of [flowCopy.landing.restartButton, flowCopy.result.retakeButton, flowCopy.chat.clearButton, flowCopy.share.button]) {
      expect(text).toContain(`[${label}]`);
    }
  });

  test("첫 진입 안내의 약속과 어긋나지 않는다", () => {
    // 안내 화면: 외부 AI 서비스로 전달 · 개인정보를 적지 말 것 · 기기에만 저장
    const notice = flowCopy.chatNotice.items.join(" ");
    expect(notice).toContain("외부 AI 서비스로 전달");
    expect(notice).toContain("서버에는 남지 않아요");
    expect(privacy.summary.items.map((item) => item.text).join(" ")).toContain("외부 AI 서비스");
  });
});

describe("초안과 확정", () => {
  test("초안인 동안에는 초안이라고 알리고, 문의처가 비어 있으면 그 칸을 싣지 않는다", () => {
    expect(["draft", "reviewed"]).toContain(privacyJson._meta.status);
    expect(privacy.reviewed).toBe(privacyJson._meta.status === "reviewed");
    if (!privacyJson.contact.operator || !privacyJson.contact.email) expect(privacy.contact).toBeNull();
  });

  test("검토를 마쳤다고 적으려면 운영자와 문의처가 있어야 한다", () => {
    if (privacyJson._meta.status === "reviewed") {
      expect(privacyJson.contact.operator).not.toBe("");
      expect(privacyJson.contact.email).toMatch(/^[^@\s]+@[^@\s]+$/);
    }
  });
});
