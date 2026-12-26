// 대화 화면의 상태 · 오류 문구 · 봇 확인 토큰 (docs/plan/stage2_plan.md 2-6, user_flow_spec.md §10)
import { describe, expect, test } from "bun:test";
import { CHAT_LIMITS, CRISIS_RESOURCES } from "../lib/chatDisplay";
import { chatErrorText, chatErrorView, formatRetryTime, type ChatErrorKind } from "../lib/chatErrors";
import { checkDraft, hasAnything, initialRoom, paragraphs, roomItems, roomReducer, type RoomAction, type RoomState } from "../lib/chatRoom";
import { actionHref, actionText, contactNote } from "../lib/chatSafety";
import { EMPTY_THREAD, readThread, serializeThread, toHistory } from "../lib/chatStorage";
import { fill, flowCopy } from "../lib/content";
import { createTurnstileTokens, TURNSTILE_SCRIPT_URL, TURNSTILE_TEST_SITE_KEY, type TurnstileApi } from "../lib/turnstile";

const AT = "2026-12-27T03:00:00.000Z";
const run = (actions: RoomAction[], from: RoomState = initialRoom(EMPTY_THREAD)) => actions.reduce(roomReducer, from);
const done = (reply: string, extra: Partial<Extract<RoomAction, { type: "done" }>> = {}): RoomAction => ({
  type: "done",
  reply,
  crisis: false,
  cutShort: false,
  at: AT,
  ...extra,
});
const providerError = chatErrorView({ code: "network" });

describe("대화 상태 (roomReducer)", () => {
  test("보내기 → 글자가 옴 → 다 받음: 끝난 주고받기만 대화에 들어간다", () => {
    let state = run([{ type: "send", message: "안녕하세요" }]);
    expect(state.thread.messages).toEqual([]);
    expect(state.pending).toEqual({ message: "안녕하세요", reply: "" });

    state = run([{ type: "text", reply: "반가" }, { type: "text", reply: "반가워요" }], state);
    expect(state.pending?.reply).toBe("반가워요");
    expect(state.thread.messages).toEqual([]);

    state = run([done("반가워요.")], state);
    expect(state.pending).toBeNull();
    expect(state.thread.messages).toEqual([
      { role: "user", content: "안녕하세요", at: AT },
      { role: "assistant", content: "반가워요.", at: AT },
    ]);
  });

  test("만든 대화는 저장했다가 그대로 읽힌다", () => {
    const state = run([
      { type: "partner", typeCode: "ENFJ" },
      { type: "send", message: "첫 글" },
      done("첫 답"),
      { type: "send", message: "힘든 글" },
      done("위기 답", { crisis: true }),
    ]);
    expect(readThread(serializeThread(state.thread), "relationship")).toEqual({ status: "ok", thread: state.thread });
    expect(toHistory(state.thread.messages, CHAT_LIMITS.history)).toHaveLength(4);
  });

  test("답을 받는 중에는 또 보내지 않는다", () => {
    const state = run([{ type: "send", message: "하나" }, { type: "send", message: "둘" }]);
    expect(state.pending?.message).toBe("하나");
  });

  test("실패: 받던 글자는 버리고 보낸 글은 남긴다. 대화에는 들어가지 않는다", () => {
    const state = run([
      { type: "send", message: "보낸 글" },
      { type: "text", reply: "받다가" },
      { type: "error", view: providerError, crisis: false },
    ]);
    expect(state.pending).toBeNull();
    expect(state.failed).toEqual({ message: "보낸 글", view: providerError, crisis: false });
    expect(state.thread.messages).toEqual([]);
  });

  test("다시 보내거나 새 글을 보내면 실패 안내가 사라진다", () => {
    const failed = run([{ type: "send", message: "보낸 글" }, { type: "error", view: providerError, crisis: true }]);
    const again = run([{ type: "send", message: failed.failed!.message }], failed);
    expect(again.failed).toBeNull();
    expect(again.pending).toEqual({ message: "보낸 글", reply: "" });
  });

  test("끊으면 보내던 것을 지운다. 대화는 그대로다", () => {
    const before = run([{ type: "send", message: "가" }, done("나")]);
    const state = run([{ type: "send", message: "다" }, { type: "text", reply: "라" }, { type: "aborted" }], before);
    expect(state.pending).toBeNull();
    expect(state.thread).toBe(before.thread);
  });

  test("늦게 온 결과는 무시한다 (보내는 중이 아닐 때의 글자 · 완료 · 오류)", () => {
    const state = run([{ type: "send", message: "가" }, done("나")]);
    for (const late of [{ type: "text", reply: "x" }, done("y"), { type: "error", view: providerError, crisis: true }, { type: "aborted" }] as RoomAction[]) {
      expect(roomReducer(state, late)).toBe(state);
    }
  });

  test("상대 유형: 정하고 지운다. 같은 값이면 대화를 다시 만들지 않는다", () => {
    const set = run([{ type: "partner", typeCode: "ENFJ" }]);
    expect(set.thread.partnerTypeCode).toBe("ENFJ");
    expect(roomReducer(set, { type: "partner", typeCode: "ENFJ" })).toBe(set);
    const cleared = roomReducer(set, { type: "partner", typeCode: null });
    expect("partnerTypeCode" in cleared.thread).toBe(false);
    expect(roomReducer(cleared, { type: "partner", typeCode: null })).toBe(cleared);
  });

  test("대화 지우기: 대화 · 상대 유형 · 보내던 것 · 실패 안내가 모두 사라진다", () => {
    const state = run([
      { type: "partner", typeCode: "ENFJ" },
      { type: "send", message: "가" },
      done("나", { cutShort: true }),
      { type: "send", message: "다" },
      { type: "error", view: providerError, crisis: true },
      { type: "clear" },
    ]);
    expect(state).toEqual(initialRoom(EMPTY_THREAD));
    expect(hasAnything(state)).toBe(false);
  });

  test("hasAnything — 남은 것이 하나라도 있으면 지울 수 있다", () => {
    expect(hasAnything(initialRoom(EMPTY_THREAD))).toBe(false);
    expect(hasAnything(run([{ type: "partner", typeCode: "INFP" }]))).toBe(true);
    expect(hasAnything(run([{ type: "send", message: "가" }]))).toBe(true);
    expect(hasAnything(run([{ type: "send", message: "가" }, { type: "error", view: providerError, crisis: false }]))).toBe(true);
    expect(hasAnything(run([{ type: "send", message: "가" }, done("나")]))).toBe(true);
  });
});

describe("화면에 그릴 것 (roomItems)", () => {
  const kinds = (state: RoomState) => roomItems(state).map((item) => item.kind);

  test("위기 안내 카드는 그 답변 바로 아래. 다시 감지되면 다시 뜬다", () => {
    const state = run([
      { type: "send", message: "가" },
      done("나", { crisis: true }),
      { type: "send", message: "다" },
      done("라"),
      { type: "send", message: "마" },
      done("바", { crisis: true }),
    ]);
    expect(kinds(state)).toEqual(["mine", "theirs", "crisis", "mine", "theirs", "mine", "theirs", "crisis"]);
  });

  test("받는 중: 첫 글자 전에는 기다림 표시, 그 뒤에는 받는 중인 답변", () => {
    const sent = run([{ type: "send", message: "가" }]);
    expect(kinds(sent)).toEqual(["mine", "waiting"]);
    const streaming = roomReducer(sent, { type: "text", reply: "나" });
    expect(roomItems(streaming)).toEqual([
      { kind: "mine", key: "pending", text: "가" },
      { kind: "theirs", key: "streaming", text: "나", streaming: true },
    ]);
  });

  test("실패: 보낸 글 + (위기면 카드) + 오류 안내. 위기 안내 카드가 오류 안내보다 먼저다", () => {
    const base: RoomAction[] = [{ type: "send", message: "가" }];
    expect(kinds(run([...base, { type: "error", view: providerError, crisis: false }]))).toEqual(["mine", "error"]);
    expect(kinds(run([...base, { type: "error", view: providerError, crisis: true }]))).toEqual(["mine", "crisis", "error"]);
  });

  test("잘린 답변 안내는 그 답변 아래에만. 다음 글을 보내면 사라진다", () => {
    const cut = run([{ type: "send", message: "가" }, done("나", { cutShort: true })]);
    expect(kinds(cut)).toEqual(["mine", "theirs", "cutShort"]);
    expect(kinds(roomReducer(cut, { type: "send", message: "다" }))).toEqual(["mine", "theirs", "mine", "waiting"]);
  });

  test("키가 겹치지 않는다", () => {
    const state = run([
      { type: "send", message: "가" },
      done("나", { crisis: true, cutShort: true }),
      { type: "send", message: "다" },
      { type: "error", view: providerError, crisis: true },
    ]);
    const keys = roomItems(state).map((item) => item.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("입력창의 글 (checkDraft)", () => {
  const idle = initialRoom(EMPTY_THREAD);
  const max = CHAT_LIMITS.maxChars;

  test("앞뒤 빈칸을 빼고 보낸다. 빈 글은 보내지 않는다", () => {
    expect(checkDraft(idle, "  안녕\n", max)).toEqual({ status: "ok", message: "안녕" });
    for (const text of ["", "   ", "\n\n", "\t"]) expect(checkDraft(idle, text, max)).toEqual({ status: "empty" });
  });

  test("최대 글자 수까지는 보내고, 한 글자라도 넘으면 보내지 않는다 (서버와 같은 기준)", () => {
    expect(checkDraft(idle, "가".repeat(max), max).status).toBe("ok");
    expect(checkDraft(idle, "가".repeat(max + 1), max)).toEqual({ status: "tooLong" });
    // 앞뒤 빈칸은 세지 않는다(보내는 글에 없다)
    expect(checkDraft(idle, ` ${"가".repeat(max)} `, max).status).toBe("ok");
  });

  test("답을 받는 중에는 보내지 않는다", () => {
    const busy = run([{ type: "send", message: "가" }]);
    expect(checkDraft(busy, "나", max)).toEqual({ status: "busy" });
    expect(checkDraft(busy, "가".repeat(max + 1), max)).toEqual({ status: "tooLong" });
  });
});

describe("답변을 문단으로 (paragraphs)", () => {
  test("빈 줄로 나누고, 문단 안의 줄바꿈은 둔다", () => {
    expect(paragraphs("하나\n\n둘\n셋\n\n\n넷 ")).toEqual(["하나", "둘\n셋", "넷"]);
    expect(paragraphs("한 문단")).toEqual(["한 문단"]);
    expect(paragraphs(" \n\n ")).toEqual([]);
  });
});

describe("오류 안내 문구", () => {
  const copy = flowCopy.chatErrors;

  test("오류 모습마다 문구가 있다", () => {
    const kindsSeen: ChatErrorKind[] = ["provider", "tooLong", "dailyLimit", "burstLimit", "globalLimit", "verification"];
    for (const kind of kindsSeen) {
      const text = chatErrorText({ kind, canRetry: false, trackKind: "limit" }, copy, 500);
      expect(text.length, kind).toBeGreaterThan(5);
      expect(text, kind).not.toMatch(/[{}]/);
    }
  });

  test("봇 확인 실패는 따로 안내하고 다시 보낼 수 있다", () => {
    for (const code of ["verification_failed", "verification_unavailable"]) {
      expect(chatErrorView({ code })).toEqual({ kind: "verification", canRetry: true, trackKind: "provider" });
    }
    expect(chatErrorText(chatErrorView({ code: "verification_failed" }), copy, 500)).toBe(copy.verification);
  });

  test("너무 김: 서버가 알려 준 수, 없으면 화면이 아는 수", () => {
    expect(chatErrorText(chatErrorView({ code: "message_too_long", max: 300 }), copy, 500)).toBe(fill(copy.tooLong, { max: 300 }));
    expect(chatErrorText(chatErrorView({ code: "message_too_long" }), copy, 500)).toBe(fill(copy.tooLong, { max: 500 }));
  });

  test("서비스 전체 한도: 다시 열리는 시각을 적는다. 읽을 수 없으면 시각 없는 문구", () => {
    const view = chatErrorView({ code: "rate_limited", scope: "global", retryAt: "2026-12-28T00:00:00.000Z" });
    expect(chatErrorText(view, copy, 500, "Asia/Seoul")).toBe(fill(copy.globalLimit, { time: "오전 9시" }));
    for (const retryAt of [undefined, "", "내일"]) {
      const later = chatErrorView({ code: "rate_limited", scope: "global", ...(retryAt !== undefined && { retryAt }) });
      expect(chatErrorText(later, copy, 500, "Asia/Seoul")).toBe(copy.globalLimitLater);
    }
  });

  test("formatRetryTime — 시간대에 맞춰, 분이 있으면 분까지", () => {
    expect(formatRetryTime("2026-12-28T00:00:00.000Z", "Asia/Seoul")).toBe("오전 9시");
    expect(formatRetryTime("2026-12-27T15:00:00.000Z", "Asia/Seoul")).toBe("오전 12시");
    expect(formatRetryTime("2026-12-28T00:00:00.000Z", "America/Los_Angeles")).toBe("오후 4시");
    expect(formatRetryTime("2026-12-28T00:00:00.000Z", "Asia/Kolkata")).toBe("오전 5:30");
    expect(formatRetryTime(undefined)).toBeNull();
    expect(formatRetryTime("x")).toBeNull();
  });
});

describe("상담 자원의 연결 버튼 (actionText)", () => {
  test("자원마다 버튼 글과 주소", () => {
    const buttons = CRISIS_RESOURCES.flatMap((resource) =>
      (resource.actions ?? []).map((action) => `${actionText(resource, action)} → ${actionHref(action)}`)
    );
    expect(buttons).toEqual([
      "전화 109 → tel:109",
      "전화 1577-0199 → tel:15770199",
      "전화 1388 → tel:1388",
      "문자 1388 → sms:1388",
      "전화 1366 → tel:1366",
      "112 경찰 → tel:112",
      "119 구급 → tel:119",
    ]);
  });

  test("버튼으로 전할 수 없는 안내(카카오톡 채널)가 있는 자원만 연락처 글을 따로 적는다", () => {
    const notes = Object.fromEntries(CRISIS_RESOURCES.map((resource) => [resource.name, contactNote(resource)]));
    expect(notes).toEqual({
      자살예방상담전화: null,
      정신건강위기상담전화: null,
      청소년상담: "1388 (문자 1388, 카카오톡 '청소년상담1388')",
      여성긴급전화: null,
      "긴급 신고": null,
    });
    expect(contactNote({ contact: "누리집에서 신청" })).toBe("누리집에서 신청");
  });

  test("안내 글에 그 번호가 없으면 연결 값 그대로", () => {
    expect(actionText({ contact: "상담 전화" }, { type: "tel", value: "129", label: "전화" })).toBe("전화 129");
    expect(actionText({ contact: "1577-0199" }, { type: "tel", value: "1577", label: "전화" })).toBe("전화 1577");
  });
});

// ── 봇 확인 토큰: 가짜 window.turnstile 로 본다 ─────────────────────────────
describe("봇 확인 토큰 (createTurnstileTokens)", () => {
  function fakeApi() {
    const calls: string[] = [];
    let params: Record<string, unknown> = {};
    const api: TurnstileApi = {
      render(container, given) {
        calls.push(`render ${container}`);
        params = given;
        return "widget-1";
      },
      execute: (container) => void calls.push(`execute ${container}`),
      reset: (id) => void calls.push(`reset ${id}`),
      remove: (id) => void calls.push(`remove ${id}`),
    };
    const fire = (name: string, ...args: unknown[]) => (params[name] as (...given: unknown[]) => unknown)(...args);
    return { api, calls, fire, params: () => params };
  }
  const setup = (timeoutMs?: number) => {
    const fake = fakeApi();
    let loads = 0;
    const tokens = createTurnstileTokens({
      siteKey: TURNSTILE_TEST_SITE_KEY,
      container: "#check",
      loadApi: async () => {
        loads += 1;
        return fake.api;
      },
      ...(timeoutMs !== undefined && { timeoutMs }),
    });
    return { ...fake, tokens, loads: () => loads };
  };
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

  test("스크립트는 Cloudflare 의 정해진 주소에서 받는다", () => {
    expect(TURNSTILE_SCRIPT_URL).toBe("https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit");
  });

  test("처음: 위젯을 그리고 확인을 시작한다. 토큰이 오면 돌려준다", async () => {
    const { tokens, calls, fire, params } = setup();
    const waiting = tokens.token();
    await tick();
    expect(calls).toEqual(["render #check", "execute #check"]);
    expect(params()).toMatchObject({
      sitekey: TURNSTILE_TEST_SITE_KEY,
      execution: "execute",
      appearance: "interaction-only",
      retry: "never",
      "response-field": false,
    });
    fire("callback", "token-1");
    expect(await waiting).toBe("token-1");
  });

  test("다음부터는 위젯을 처음 상태로 돌리고 다시 확인한다 (토큰은 한 번만 쓴다)", async () => {
    const { tokens, calls, fire } = setup();
    const first = tokens.token();
    await tick();
    fire("callback", "token-1");
    await first;
    const second = tokens.token();
    await tick();
    expect(calls).toEqual(["render #check", "execute #check", "reset widget-1", "execute #check"]);
    fire("callback", "token-2");
    expect(await second).toBe("token-2");
  });

  test("확인 실패 · 시간 초과 · 지원하지 않는 브라우저 · 빈 토큰은 오류다", async () => {
    for (const [name, args] of [
      ["error-callback", ["300030"]],
      ["timeout-callback", []],
      ["unsupported-callback", []],
      ["callback", [""]],
      ["callback", [undefined]],
    ] as [string, unknown[]][]) {
      const { tokens, fire } = setup();
      const waiting = tokens.token();
      await tick();
      fire(name, ...args);
      await expect(waiting).rejects.toThrow(/^turnstile:/);
    }
  });

  test("오류 내용(코드)은 밖으로 내보내지 않는다", async () => {
    const { tokens, fire } = setup();
    const waiting = tokens.token();
    await tick();
    expect(fire("error-callback", "600010")).toBe(true);
    await expect(waiting).rejects.toThrow("turnstile:error");
  });

  test("실패한 뒤에도 다시 받을 수 있다", async () => {
    const { tokens, fire } = setup();
    const failed = tokens.token();
    await tick();
    fire("error-callback", "x");
    await expect(failed).rejects.toThrow();
    const again = tokens.token();
    await tick();
    fire("callback", "token-2");
    expect(await again).toBe("token-2");
  });

  test("스크립트를 불러오지 못하면 오류다 (광고 차단 · 오프라인)", async () => {
    const tokens = createTurnstileTokens({
      siteKey: "k",
      container: "#check",
      loadApi: () => Promise.reject(new Error("turnstile:script")),
    });
    await expect(tokens.token()).rejects.toThrow("turnstile:script");
  });

  test("끊으면 그만둔다. 이미 끊긴 신호면 스크립트도 부르지 않는다", async () => {
    const { tokens, loads } = setup();
    const controller = new AbortController();
    const waiting = tokens.token(controller.signal);
    await tick();
    controller.abort();
    await expect(waiting).rejects.toThrow("turnstile:aborted");
    await expect(tokens.token(controller.signal)).rejects.toThrow("turnstile:aborted");
    expect(loads()).toBe(1);
  });

  test("정해진 시간 안에 끝나지 않으면 그만둔다", async () => {
    const { tokens } = setup(5);
    await expect(tokens.token()).rejects.toThrow("turnstile:timeout");
  });

  test("늦게 온 토큰은 버린다 (끊은 뒤 · 그만둔 뒤)", async () => {
    const { tokens, fire } = setup(5);
    await expect(tokens.token()).rejects.toThrow("turnstile:timeout");
    expect(() => fire("callback", "late")).not.toThrow();
  });

  test("화면을 떠나면 위젯을 치우고, 기다리던 요청은 오류로 끝난다", async () => {
    const { tokens, calls } = setup();
    const waiting = tokens.token();
    await tick();
    tokens.dispose();
    await expect(waiting).rejects.toThrow("turnstile:disposed");
    expect(calls.at(-1)).toBe("remove widget-1");
    await expect(tokens.token()).rejects.toThrow("turnstile:disposed");
  });
});
