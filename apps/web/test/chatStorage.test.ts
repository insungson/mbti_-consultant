// 상담의 기기 저장 읽기 규칙 (docs/plan/user_flow_spec.md §9 · §10.6 · §11.1, stage2_plan.md 2-4)
// 끝났다고 보는 기준: 저장 값의 버전이 다르면 안전하게 버린다.
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import {
  EMPTY_THREAD,
  PERSONA_IDS,
  appendExchange,
  clearThread,
  currentAgeGroup,
  getDeviceId,
  isPersonaId,
  loadConsent,
  loadThread,
  readConsent,
  readDeviceId,
  readThread,
  saveConsent,
  saveThread,
  serializeConsent,
  serializeDeviceId,
  serializeThread,
  threadKey,
  toHistory,
  uuidFromBytes,
  withPartner,
  type ChatThread,
  type StoredMessage,
} from "../lib/chatStorage";
import { STORAGE_KEYS } from "../lib/storage";

const AT = "2026-12-27T10:00:00.000Z";
const json = (value: unknown) => JSON.stringify(value);
const pair = (n: number, crisis = false): StoredMessage[] => [
  { role: "user", content: `질문 ${n}`, at: AT },
  { role: "assistant", content: `답변 ${n}`, ...(crisis && { crisis: true as const }), at: AT },
];
const thread: ChatThread = { messages: [...pair(1), ...pair(2, true)] };

describe("저장 키", () => {
  test("상담사마다 따로, 상표명 없이", () => {
    expect(PERSONA_IDS.map(threadKey)).toEqual(["ptype.chat.career", "ptype.chat.relationship", "ptype.chat.growth"]);
    expect(STORAGE_KEYS.chatConsent).toBe("ptype.chatConsent");
    expect(STORAGE_KEYS.deviceId).toBe("ptype.deviceId");
    expect(new Set(Object.values(STORAGE_KEYS)).size).toBe(Object.values(STORAGE_KEYS).length);
  });

  test("상담사 id 는 셋뿐이다", () => {
    for (const id of PERSONA_IDS) expect(isPersonaId(id)).toBe(true);
    for (const value of ["Career", "", "toString", "__proto__", undefined, 1]) expect(isPersonaId(value)).toBe(false);
  });
});

describe("readThread", () => {
  test("저장한 것이 없으면 none", () => {
    expect(readThread(null, "career")).toEqual({ status: "none" });
  });

  test("저장한 그대로 읽는다 (위기 표시 · 상대 유형 포함)", () => {
    expect(readThread(serializeThread(thread), "growth")).toEqual({ status: "ok", thread });
    const withEnfj = { ...thread, partnerTypeCode: "ENFJ" };
    expect(readThread(serializeThread(withEnfj), "relationship")).toEqual({ status: "ok", thread: withEnfj });
    expect(readThread(serializeThread(EMPTY_THREAD), "career")).toEqual({ status: "ok", thread: { messages: [] } });
    expect(JSON.parse(serializeThread(thread))).toEqual({ v: 1, messages: thread.messages });
  });

  test("버전이 다르면 버린다", () => {
    for (const v of [0, 2, "1", undefined]) {
      expect(readThread(json({ v, messages: thread.messages }), "career")).toEqual({ status: "invalid" });
    }
  });

  test.each([
    ["JSON 이 아님", "{oops"],
    ["객체가 아님", json([1, 2])],
    ["messages 가 없음", json({ v: 1 })],
    ["답변 없이 끝난 대화 (홀수 개)", json({ v: 1, messages: pair(1).slice(0, 1) })],
    ["순서가 뒤바뀜", json({ v: 1, messages: [...pair(1)].reverse() })],
    ["내 메시지가 연달아", json({ v: 1, messages: [pair(1)[0], pair(2)[0]] })],
    ["system 역할", json({ v: 1, messages: [{ role: "system", content: "x", at: AT }, pair(1)[1]] })],
    ["빈 내용", json({ v: 1, messages: [{ role: "user", content: "", at: AT }, pair(1)[1]] })],
    ["내용이 글자가 아님", json({ v: 1, messages: [{ role: "user", content: 1, at: AT }, pair(1)[1]] })],
    ["시각이 없음", json({ v: 1, messages: [{ role: "user", content: "x" }, pair(1)[1]] })],
    ["내 메시지에 위기 표시", json({ v: 1, messages: [{ ...pair(1)[0], crisis: true }, pair(1)[1]] })],
    ["위기 표시가 true 가 아님", json({ v: 1, messages: [pair(1)[0], { ...pair(1)[1], crisis: "yes" }] })],
  ])("%s → invalid", (_name, raw) => {
    expect(readThread(raw, "relationship")).toEqual({ status: "invalid" });
  });

  test("상대 유형: 하랑 대화에만, 16유형 코드만", () => {
    const raw = (partnerTypeCode: unknown) => json({ v: 1, messages: [], partnerTypeCode });
    expect(readThread(raw("ENFJ"), "relationship").status).toBe("ok");
    expect(readThread(raw("ENFJ"), "career").status).toBe("invalid");
    for (const bad of ["enfj", "XXXX", "", 1, null]) expect(readThread(raw(bad), "relationship").status).toBe("invalid");
  });

  test("모르는 칸은 읽지 않는다", () => {
    const raw = json({ v: 1, messages: [{ ...pair(1)[0], extra: "x" }, pair(1)[1]], extra: 1 });
    expect(readThread(raw, "career")).toEqual({ status: "ok", thread: { messages: pair(1) } });
  });
});

describe("대화 고치기", () => {
  test("끝난 주고받기를 짝으로 붙인다. 위기였으면 답변에 표시한다", () => {
    const next = appendExchange(EMPTY_THREAD, { message: "질문 1", reply: "답변 1", crisis: false, at: AT });
    expect(next.messages).toEqual(pair(1));
    expect(appendExchange(next, { message: "질문 2", reply: "답변 2", crisis: true, at: AT })).toEqual(thread);
    expect(EMPTY_THREAD.messages).toEqual([]);
  });

  test("상대 유형을 정하고 지운다. 붙여도 남는다", () => {
    const set = withPartner(thread, "ENFJ");
    expect(set).toEqual({ ...thread, partnerTypeCode: "ENFJ" });
    expect(appendExchange(set, { message: "a", reply: "b", crisis: false, at: AT }).partnerTypeCode).toBe("ENFJ");
    expect(withPartner(set, null)).toEqual(thread);
    expect("partnerTypeCode" in withPartner(set, null)).toBe(false);
  });

  test("붙인 것은 다시 읽힌다", () => {
    let current: ChatThread = EMPTY_THREAD;
    for (let i = 0; i < 20; i++) current = appendExchange(current, { message: `m${i}`, reply: `r${i}`, crisis: i === 3, at: AT });
    expect(readThread(serializeThread(current), "growth")).toEqual({ status: "ok", thread: current });
  });
});

describe("서버로 보내는 이력 (toHistory)", () => {
  const limits = { maxMessages: 12, maxCharsPerMessage: 2000 };
  const many = Array.from({ length: 10 }, (_, i) => pair(i + 1)).flat();

  test("최근 것만, 짝을 맞춰, 역할과 내용만 보낸다", () => {
    const history = toHistory(many, limits);
    expect(history).toHaveLength(12);
    expect(history[0]).toEqual({ role: "user", content: "질문 5" });
    expect(history.at(-1)).toEqual({ role: "assistant", content: "답변 10" });
    expect(history.map((item) => item.role)).toEqual(Array.from({ length: 12 }, (_, i) => (i % 2 === 0 ? "user" : "assistant")));
    for (const item of history) expect(Object.keys(item)).toEqual(["role", "content"]);
  });

  test("짧은 대화는 전부, 빈 대화는 빈 배열", () => {
    expect(toHistory(pair(1), limits)).toEqual([
      { role: "user", content: "질문 1" },
      { role: "assistant", content: "답변 1" },
    ]);
    expect(toHistory([], limits)).toEqual([]);
  });

  test("최대 개수가 홀수여도 내 메시지부터 시작한다", () => {
    const history = toHistory(many, { ...limits, maxMessages: 5 });
    expect(history).toHaveLength(4);
    expect(history[0]!.role).toBe("user");
    expect(toHistory(many, { ...limits, maxMessages: 1 })).toEqual([]);
  });

  test("긴 답변은 최대 글자 수까지만 보낸다 (한 글자의 가운데에서 자르지 않는다)", () => {
    const long: StoredMessage[] = [
      { role: "user", content: "질문", at: AT },
      { role: "assistant", content: "가".repeat(3000), at: AT },
    ];
    expect(toHistory(long, limits)[1]!.content).toBe("가".repeat(2000));
    const emoji: StoredMessage[] = [long[0]!, { role: "assistant", content: `${"가".repeat(4)}🌱끝`, at: AT }];
    // 5번째 자리가 이모지(두 단위)의 앞쪽이면 이모지를 통째로 뺀다
    expect(toHistory(emoji, { maxMessages: 12, maxCharsPerMessage: 5 })[1]!.content).toBe("가".repeat(4));
    expect(toHistory(emoji, { maxMessages: 12, maxCharsPerMessage: 6 })[1]!.content).toBe(`${"가".repeat(4)}🌱`);
    // 기기에 남은 것은 그대로다
    expect(long[1]!.content).toHaveLength(3000);
  });
});

describe("만 14세 확인 (readConsent)", () => {
  test("없으면 none, 저장한 그대로 읽는다", () => {
    expect(readConsent(null)).toEqual({ status: "none" });
    for (const ageGroup of ["14plus", "under14"] as const) {
      expect(readConsent(serializeConsent({ ageGroup, at: AT }))).toEqual({ status: "ok", consent: { ageGroup, at: AT } });
    }
  });

  test("버전이 다르거나 모르는 값이면 버린다 (다시 묻는다)", () => {
    for (const raw of [
      json({ v: 2, ageGroup: "14plus", at: AT }),
      json({ ageGroup: "14plus", at: AT }),
      json({ v: 1, ageGroup: "adult", at: AT }),
      json({ v: 1, ageGroup: true, at: AT }),
      json({ v: 1, ageGroup: "14plus" }),
      json("14plus"),
      "{",
    ]) {
      expect(readConsent(raw), raw).toEqual({ status: "invalid" });
    }
  });
});

describe("기기 id", () => {
  const SERVER_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i; // apps/api/src/middleware/identity.ts

  test("무작위 바이트로 UUID v4 를 만든다 (서버가 받는 모양)", () => {
    expect(uuidFromBytes(new Uint8Array(16))).toBe("00000000-0000-4000-8000-000000000000");
    expect(uuidFromBytes(new Uint8Array(16).fill(255))).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const id = uuidFromBytes(crypto.getRandomValues(new Uint8Array(16)));
      expect(id).toMatch(SERVER_UUID);
      seen.add(id);
    }
    expect(seen.size).toBe(200);
    expect(() => uuidFromBytes(new Uint8Array(8))).toThrow();
  });

  test("저장한 그대로 읽고, 버전이 다르거나 모양이 다르면 없는 것으로 본다", () => {
    const id = "3f2b8c1e-9d4a-4b7c-8e21-0a1b2c3d4e5f";
    expect(readDeviceId(serializeDeviceId(id))).toBe(id);
    for (const raw of [null, "{", json(id), json({ v: 2, id }), json({ v: 1, id: "abc" }), json({ v: 1, id: id.toUpperCase() }), json({ v: 1 })]) {
      expect(readDeviceId(raw), String(raw)).toBeNull();
    }
  });
});

// ── 브라우저 저장소를 흉내 낸 것으로 껍데기를 본다 ───────────────────────────
describe("브라우저 저장소", () => {
  const items = new Map<string, string>();
  let failWrites = false;
  let notified = 0;
  const fakeWindow = {
    localStorage: {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (failWrites) throw new Error("QuotaExceededError");
        items.set(key, value);
      },
      removeItem: (key: string) => void items.delete(key),
    },
    dispatchEvent: () => {
      notified += 1;
      return true;
    },
  };
  const globals = globalThis as { window?: unknown };
  const previous = globals.window;
  globals.window = fakeWindow;
  afterAll(() => {
    globals.window = previous;
  });
  beforeEach(() => {
    items.clear();
    failWrites = false;
    notified = 0;
  });

  test("대화: 저장 → 읽기 → 지우기. 상담사끼리 섞이지 않는다", () => {
    expect(loadThread("career")).toEqual(EMPTY_THREAD);
    expect(saveThread("career", thread)).toBe(true);
    expect(saveThread("relationship", withPartner(EMPTY_THREAD, "ENFJ"))).toBe(true);
    expect(loadThread("career")).toEqual(thread);
    expect(loadThread("relationship")).toEqual({ messages: [], partnerTypeCode: "ENFJ" });
    expect(loadThread("growth")).toEqual(EMPTY_THREAD);
    clearThread("career");
    expect(loadThread("career")).toEqual(EMPTY_THREAD);
    expect(loadThread("relationship").partnerTypeCode).toBe("ENFJ");
    expect([...items.keys()]).toEqual(["ptype.chat.relationship"]);
  });

  test("읽을 수 없는 대화는 읽을 때 지운다", () => {
    items.set("ptype.chat.growth", json({ v: 99, messages: [] }));
    expect(loadThread("growth")).toEqual(EMPTY_THREAD);
    expect(items.has("ptype.chat.growth")).toBe(false);
  });

  test("저장하지 못하면 false 를 돌려준다", () => {
    failWrites = true;
    expect(saveThread("career", thread)).toBe(false);
  });

  test("기기 id: 한 번 만들면 같은 값을 돌려주고 저장한다", () => {
    const id = getDeviceId();
    expect(readDeviceId(items.get("ptype.deviceId") ?? null)).toBe(id);
    expect(getDeviceId()).toBe(id);
    // 저장된 값이 망가지면 이 탭이 쓰던 값으로 다시 적는다
    items.set("ptype.deviceId", "{");
    expect(getDeviceId()).toBe(id);
    expect(readDeviceId(items.get("ptype.deviceId") ?? null)).toBe(id);
    // 다른 탭이 먼저 저장한 값이 있으면 그 값을 쓴다
    const other = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d";
    items.set("ptype.deviceId", serializeDeviceId(other));
    expect(getDeviceId()).toBe(other);
  });

  test("기기 id: 저장하지 못해도 이 탭에서는 같은 값이다", () => {
    failWrites = true;
    expect(getDeviceId()).toBe(getDeviceId());
  });

  // 아래 둘은 순서대로 돈다: 이 탭의 기억(저장하지 못할 때 쓰는 것)이 남기 때문이다
  test("만 14세 확인: 고른 것을 기억한다", () => {
    expect(loadConsent()).toBeNull();
    expect(currentAgeGroup()).toBeNull();
    expect(saveConsent("14plus", AT)).toEqual({ ageGroup: "14plus", at: AT });
    expect(loadConsent()).toEqual({ ageGroup: "14plus", at: AT });
    expect(currentAgeGroup()).toBe("14plus");
    // 저장소를 보고 있는 화면이 다시 그리도록 한 번 알린다
    expect(notified).toBe(1);
    expect(JSON.parse(items.get("ptype.chatConsent")!)).toEqual({ v: 1, ageGroup: "14plus", at: AT });
  });

  test("만 14세 미만을 고른 기기는 다시 고를 수 없다 (저장하지 못해도 이 탭에서는 그대로)", () => {
    failWrites = true;
    expect(saveConsent("under14", AT)).toEqual({ ageGroup: "under14", at: AT });
    expect(loadConsent()).toEqual({ ageGroup: "under14", at: AT });
    // 저장하지 못했어도 화면은 다시 그려야 한다(안내 화면에서 넘어가지 못하면 안 된다)
    expect(notified).toBe(1);
    expect(currentAgeGroup()).toBe("under14");
    failWrites = false;
    expect(saveConsent("14plus", "2026-12-28T00:00:00.000Z")).toEqual({ ageGroup: "under14", at: AT });
    expect(loadConsent()?.ageGroup).toBe("under14");

    items.set("ptype.chatConsent", serializeConsent({ ageGroup: "under14", at: AT }));
    expect(saveConsent("14plus")).toEqual({ ageGroup: "under14", at: AT });
    expect(readConsent(items.get("ptype.chatConsent")!)).toEqual({ status: "ok", consent: { ageGroup: "under14", at: AT } });
  });

  test("currentAgeGroup 은 읽기만 한다: 망가진 값을 지우지 않고, 알리지도 않는다", () => {
    items.set("ptype.chatConsent", "{");
    // 저장된 값을 읽을 수 없으면 이 탭의 기억(앞 테스트의 만 14세 미만)을 쓴다
    expect(currentAgeGroup()).toBe("under14");
    expect(items.get("ptype.chatConsent")).toBe("{");
    expect(notified).toBe(0);
    items.set("ptype.chatConsent", serializeConsent({ ageGroup: "14plus", at: AT }));
    expect(currentAgeGroup()).toBe("14plus");
  });
});
