// 웹의 상담 모듈을 실제 API 앱(apps/api)에 붙여 본다. 제공자만 가짜다(Cloudflare 를 부르지 않는다).
// 웹과 API 는 계약(apps/api/openapi.json)으로만 이어지므로, 둘이 어긋나면 여기서 먼저 걸린다.
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FAKE_ENV, providersFor, startFakeProvider } from "../../../packages/core/test/fakeProvider";
import { FIXED_NOW, SESSION_TTL_SECONDS, adviceWith, makeApp, type AppOptions } from "../../api/test/helpers";
import { createChatClient, type ChatOutcome, type ChatRequest } from "../lib/chatApi";
import { CHAT_LIMITS, CRISIS_RESOURCES, LOCAL_SAFETY } from "../lib/chatDisplay";
import { chatErrorView } from "../lib/chatErrors";
import { EMPTY_THREAD, appendExchange, toHistory, uuidFromBytes, type ChatThread } from "../lib/chatStorage";
import { TYPE_CODES } from "../lib/content";

const fake = startFakeProvider();
afterAll(() => fake.stop());
beforeEach(() => {
  fake.requests.length = 0;
  fake.behave({ kind: "reply", chunks: ["네, ", "천천히 ", "들을게요 🌱"], sliceBytes: 7 });
});

const CRISIS = "이제 그만 죽고 싶어요";
const request: ChatRequest = { personaId: "growth", typeCode: "INFP", message: "요즘 잠이 잘 안 와요.", history: [] };

function connect(options: AppOptions = {}) {
  const app = makeApp({
    ...options,
    advice: adviceWith(() => providersFor(fake, { firstTokenTimeoutMs: 300, totalTimeoutMs: 1500 }), FAKE_ENV),
  });
  const deviceId = uuidFromBytes(crypto.getRandomValues(new Uint8Array(16)));
  const state = { clientNow: FIXED_NOW.getTime(), turnstile: 0 };
  const client = createChatClient({
    deviceId: () => deviceId,
    turnstileToken: async () => `turnstile-${++state.turnstile}`,
    safety: LOCAL_SAFETY,
    baseUrl: "",
    now: () => state.clientNow,
    fetch: async (path, init) => app.request(path, init, "203.0.113.7"),
  });
  return { ...app, client, state, deviceId };
}

const expectError = (outcome: ChatOutcome) => {
  if (outcome.status !== "error") throw new Error(`오류여야 한다: ${JSON.stringify(outcome)}`);
  return outcome;
};

describe("웹 모듈 ↔ API", () => {
  test("봇 확인 → 세션 → 대화: 답변이 조각으로 오고 끝까지 온다", async () => {
    const { client, turnstileTokens, lines } = connect();
    const seen: string[] = [];
    const outcome = await client.send(request, { onText: (text) => seen.push(text) });
    expect(outcome).toEqual({ status: "done", reply: "네, 천천히 들을게요 🌱", crisis: false, resources: [], cutShort: false });
    expect(seen).toEqual(["네, ", "네, 천천히 ", "네, 천천히 들을게요 🌱"]);
    expect(turnstileTokens).toEqual(["turnstile-1"]);
    expect(lines.map((line) => JSON.parse(line).status)).toEqual([200, 200]);
  });

  test("웹이 만든 기기 id 를 서버가 받는다. 16유형 · 세 상담사 모두", async () => {
    const { client } = connect();
    for (const personaId of ["career", "relationship", "growth"] as const) {
      expect((await client.send({ ...request, personaId })).status).toBe("done");
    }
    for (const typeCode of TYPE_CODES) expect((await client.send({ ...request, typeCode })).status, typeCode).toBe("done");
  });

  test("하랑에게 상대 유형을 보내면 제공자 요청에 궁합이 실린다", async () => {
    const { client } = connect();
    await client.send({ ...request, personaId: "relationship" });
    await client.send({ ...request, personaId: "relationship", partnerTypeCode: "ENFJ" });
    const [without, withPartner] = fake.requests.map((r) => JSON.stringify(r.body));
    expect(withPartner!.length).toBeGreaterThan(without!.length);
    expect(withPartner).toContain("ENFJ");
  });

  test("서버에서 세션이 만료돼도 다시 받아 답변이 온다 (사용자는 모른다)", async () => {
    const { client, setNow, state, turnstileTokens } = connect();
    expect((await client.send(request)).status).toBe("done");
    // 서버 시계만 만료 뒤로 간다(브라우저 시계가 늦은 경우)
    setNow(new Date(FIXED_NOW.getTime() + SESSION_TTL_SECONDS * 1000 + 1000));
    expect((await client.send(request)).status).toBe("done");
    expect(turnstileTokens).toEqual(["turnstile-1", "turnstile-2"]);
    expect(state.turnstile).toBe(2);
  });

  test("기기에 쌓인 긴 대화의 이력을 서버가 받는다 (최근 것만 · 긴 답변은 잘라서)", async () => {
    const { client } = connect();
    let thread: ChatThread = EMPTY_THREAD;
    for (let i = 0; i < 15; i++) {
      thread = appendExchange(thread, { message: `질문 ${i}`, reply: i === 13 ? "가".repeat(3000) : `답변 ${i}`, crisis: false, at: "" });
    }
    const history = toHistory(thread.messages, CHAT_LIMITS.history);
    expect(history).toHaveLength(CHAT_LIMITS.history.maxMessages);
    expect((await client.send({ ...request, history })).status).toBe("done");
    const sent = (fake.requests.at(-1)!.body.messages as { role: string; content: string }[]).slice(1);
    expect(sent.map((m) => m.role)).toEqual([...history.map((m) => m.role), "user"]);
    expect(sent.at(-1)!.content).toContain(request.message);
    expect(sent[0]!.content).toBe("질문 9");

    // 자르지 않고 보내면 서버가 거절한다 → 그래서 웹이 자른다
    const raw = thread.messages.slice(-CHAT_LIMITS.history.maxMessages).map(({ role, content }) => ({ role, content }));
    expect(expectError(await client.send({ ...request, history: raw })).error).toEqual({ code: "invalid_request" });
  });
});

describe("위기", () => {
  test("위기 메시지: 서버가 준 자원이 웹이 가진 목록과 같다", async () => {
    const { client } = connect();
    const outcome = await client.send({ ...request, message: CRISIS });
    expect(outcome).toMatchObject({ status: "done", crisis: true });
    if (outcome.status === "done") expect(outcome.resources).toEqual(CRISIS_RESOURCES);
  });

  test("제공자가 멈춰도 위기 메시지에는 고정 안내가 답으로 온다", async () => {
    fake.behave({ kind: "status", status: 500 });
    const { client } = connect();
    const outcome = await client.send({ ...request, message: CRISIS });
    expect(outcome).toMatchObject({ status: "done", crisis: true, resources: CRISIS_RESOURCES });
    if (outcome.status === "done") expect(outcome.reply).toContain("109");
  });

  test("한도를 넘어도 위기 메시지에는 고정 안내가 온다. 평범한 메시지는 한도 안내", async () => {
    const { client } = connect({ limits: { perDevicePerDay: 1 } });
    expect((await client.send(request)).status).toBe("done");
    const limited = expectError(await client.send(request));
    expect(limited.error).toEqual({ code: "rate_limited", scope: "device", retryAt: "2026-12-26T15:00:00.000Z" });
    expect(chatErrorView(limited.error)).toEqual({ kind: "dailyLimit", canRetry: false, trackKind: "limit", retryAt: "2026-12-26T15:00:00.000Z" });
    expect(limited.crisis).toBe(false);
    expect(await client.send({ ...request, message: CRISIS })).toMatchObject({ status: "done", crisis: true });
  });
});

describe("오류", () => {
  test("제공자가 멈추면 다시 보낼 수 있는 오류다", async () => {
    fake.behave({ kind: "status", status: 500 });
    const { client } = connect();
    const outcome = expectError(await client.send(request));
    expect(outcome).toEqual({ status: "error", error: { code: "provider_unavailable" }, crisis: false, resources: [] });
    expect(chatErrorView(outcome.error).canRetry).toBe(true);
  });

  test("받다가 끊기면 받은 글자를 버린다", async () => {
    fake.behave({ kind: "cut", chunks: ["말하다가 "] });
    const { client } = connect();
    const seen: string[] = [];
    const outcome = expectError(await client.send(request, { onText: (text) => seen.push(text) }));
    expect(seen).toEqual(["말하다가 "]);
    expect(outcome.error).toEqual({ code: "provider_unavailable" });
  });

  test("최대 글자 수: 화면이 아는 숫자와 서버의 제한이 같다", async () => {
    const { client } = connect();
    expect((await client.send({ ...request, message: "가".repeat(CHAT_LIMITS.maxChars) })).status).toBe("done");
    const outcome = expectError(await client.send({ ...request, message: "가".repeat(CHAT_LIMITS.maxChars + 1) }));
    expect(outcome.error).toEqual({ code: "message_too_long", max: CHAT_LIMITS.maxChars });
    expect(chatErrorView(outcome.error)).toEqual({ kind: "tooLong", canRetry: false, trackKind: "provider", max: CHAT_LIMITS.maxChars });
  });

  test.each([
    ["기기", { perDevicePerDay: 1 }, "dailyLimit"],
    ["회선", { perIpPerDay: 1 }, "dailyLimit"],
    ["전체", { globalPerDay: 1 }, "globalLimit"],
    ["분당", { perDevicePerMinute: 1 }, "burstLimit"],
  ] as const)("%s 한도 → %s", async (_name, limits, kind) => {
    const { client } = connect({ limits });
    expect((await client.send(request)).status).toBe("done");
    const view = chatErrorView(expectError(await client.send(request)).error);
    expect(view.kind).toBe(kind);
    expect(view.trackKind).toBe("limit");
    expect(Date.parse(view.retryAt ?? "")).toBeGreaterThan(FIXED_NOW.getTime());
  });

  test("봇 확인을 통과하지 못하면 대화를 보내지 않는다", async () => {
    const rejected = connect({ turnstile: () => "rejected" });
    expect(expectError(await rejected.client.send(request)).error).toEqual({ code: "verification_failed" });
    const down = connect({ turnstile: () => "unavailable" });
    expect(expectError(await down.client.send(request)).error).toEqual({ code: "verification_unavailable" });
    expect(fake.requests).toHaveLength(0);
  });

  test("받는 중에 끊으면 제공자 호출도 끊긴다", async () => {
    fake.behave({ kind: "stall", chunks: ["네, "] });
    const { client } = connect();
    const controller = new AbortController();
    const before = fake.aborted;
    const outcome = await client.send(request, { signal: controller.signal, onText: () => controller.abort() });
    expect(outcome).toEqual({ status: "aborted" });
    await Bun.sleep(50);
    expect(fake.aborted).toBe(before + 1);
  });
});

describe("계약 문서(openapi.json)에 웹이 쓰는 칸이 있다", () => {
  const doc = JSON.parse(readFileSync(join(import.meta.dir, "..", "..", "api", "openapi.json"), "utf-8"));
  const props = (name: string) => Object.keys(doc.components.schemas[name].properties);

  test("보내는 것", () => {
    expect(props("ChatRequest")).toEqual(expect.arrayContaining(["personaId", "typeCode", "message", "history", "partnerTypeCode"]));
    expect(doc.components.schemas.ChatRequest.required.sort()).toEqual(["message", "personaId", "typeCode"]);
    expect(props("SessionRequest")).toEqual(["turnstileToken"]);
    const headers = (path: string) => doc.paths[path].post.parameters.filter((p: { in: string }) => p.in === "header").map((p: { name: string }) => p.name);
    expect(headers("/session")).toEqual(["x-device-id"]);
    expect(headers("/chat")).toEqual(["x-device-id", "x-session-token"]);
  });

  test("받는 것", () => {
    expect(props("Session")).toEqual(expect.arrayContaining(["sessionToken", "expiresAt"]));
    expect(props("ChatDeltaEvent")).toContain("text");
    expect(props("ChatDoneEvent")).toEqual(expect.arrayContaining(["safety", "finishReason"]));
    expect(props("ChatErrorEvent")).toEqual(expect.arrayContaining(["error", "safety"]));
    expect(props("ChatSafety")).toEqual(expect.arrayContaining(["crisis", "resources"]));
    expect(props("CrisisResource")).toEqual(expect.arrayContaining(["name", "contact", "use", "audience", "hours", "actions"]));
    expect(Object.keys(doc.components.schemas.Error.properties.error.properties)).toEqual(
      expect.arrayContaining(["code", "max", "scope", "retryAt"]),
    );
  });
});
