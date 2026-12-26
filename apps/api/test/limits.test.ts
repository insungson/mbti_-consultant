// POST /session · 세션 확인 · 사용 한도가 경로에서 맞게 도는지 (docs/plan/stage2_plan.md 2-3, 완료 기준 2 · 7)
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseSSE } from "@repo/core/sse";
import { FAKE_ENV, providersFor, startFakeProvider } from "../../../packages/core/test/fakeProvider";
import { ErrorSchema } from "../src/errors";
import { chatLimits } from "../src/limits";
import { ChatDoneSchema } from "../src/routes/chat";
import { SessionSchema } from "../src/routes/session";
import { DEVICE, FIXED_NOW, SESSION_TTL_SECONDS, adviceWith, authHeaders, makeApp, postJson, type AppOptions } from "./helpers";

const fake = startFakeProvider();
afterAll(() => fake.stop());
beforeEach(() => {
  fake.requests.length = 0;
  fake.behave({ kind: "reply", chunks: ["네, ", "들을게요."] });
});

const OTHER_DEVICE = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d";
const CRISIS = "이제 그만 죽고 싶어요";
const body = { personaId: "growth", typeCode: "INFP", message: "요즘 잠이 잘 안 와요." };

function app(options: AppOptions = {}) {
  const made = makeApp({ ...options, advice: adviceWith(() => providersFor(fake, { firstTokenTimeoutMs: 300, totalTimeoutMs: 1500 }), FAKE_ENV) });
  const chat = (headers: Record<string, string> = authHeaders(), message: string = body.message, ip = "203.0.113.7") =>
    made.request("/chat", postJson(JSON.stringify({ ...body, message }), headers), ip);
  return { ...made, chat };
}

async function finish(res: Response) {
  const events: { event: string; data: any }[] = [];
  for await (const m of parseSSE(res.body!)) events.push({ event: m.event, data: JSON.parse(m.data) });
  return { events, last: events.at(-1), text: events.map((e) => (e.event === "delta" ? e.data.text : "")).join("") };
}

async function expectError(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  const error = ErrorSchema.strict().parse(await res.json()).error;
  expect(error.code).toBe(code);
  return error;
}

describe("POST /session", () => {
  const sessionInit = (token: unknown = "XXXX.DUMMY.TOKEN.XXXX", headers: Record<string, string> = { "X-Device-Id": DEVICE }) =>
    postJson(JSON.stringify({ turnstileToken: token }), headers);

  test("봇 확인을 통과하면 토큰을 주고, 그 토큰으로 대화가 된다", async () => {
    const { request, chat, turnstileTokens } = app();
    const res = await request("/session", sessionInit());
    expect(res.status).toBe(200);
    const session = SessionSchema.strict().parse(await res.json());
    expect(session.expiresAt).toBe(new Date(FIXED_NOW.getTime() + SESSION_TTL_SECONDS * 1000).toISOString());
    expect(turnstileTokens).toEqual(["XXXX.DUMMY.TOKEN.XXXX"]);

    const answered = await chat({ "X-Device-Id": DEVICE, "X-Session-Token": session.sessionToken });
    expect(answered.status).toBe(200);
    expect((await finish(answered)).last?.event).toBe("done");
  });

  test("Turnstile 이 거절하면 403, 확인하지 못하면 503. 토큰을 주지 않는다", async () => {
    const rejected = app({ turnstile: () => "rejected" });
    const first = await rejected.request("/session", sessionInit());
    const text = await first.clone().text();
    await expectError(first, 403, "verification_failed");
    expect(text).not.toContain("sessionToken");
    await expectError(await app({ turnstile: () => "unavailable" }).request("/session", sessionInit()), 503, "verification_unavailable");
  });

  test.each([
    ["토큰 없음", {}],
    ["빈 토큰", { turnstileToken: "" }],
    ["글자가 아님", { turnstileToken: 1 }],
    ["너무 긴 토큰", { turnstileToken: "x".repeat(5000) }],
  ])("%s → 400 이고 Turnstile 을 부르지 않는다", async (_name, payload) => {
    const { request, turnstileTokens } = app();
    await expectError(await request("/session", postJson(JSON.stringify(payload), { "X-Device-Id": DEVICE })), 400, "invalid_request");
    expect(turnstileTokens).toEqual([]);
  });

  test("기기 id 가 없으면 400", async () => {
    await expectError(await app().request("/session", sessionInit("t", {})), 400, "invalid_request");
  });

  test("같은 회선에서 너무 자주 부르면 429 (burst) 이고 Turnstile 을 더 부르지 않는다", async () => {
    const { request, turnstileTokens, lines } = app({ issuePerIpPerMinute: 2 });
    for (let i = 0; i < 2; i++) expect((await request("/session", sessionInit(), "203.0.113.7")).status).toBe(200);
    const error = await expectError(await request("/session", sessionInit(), "203.0.113.7"), 429, "rate_limited");
    expect(error.scope).toBe("burst");
    expect(error.retryAt).toBe(new Date(FIXED_NOW.getTime() + 60_000).toISOString());
    expect(turnstileTokens).toHaveLength(2);
    expect((await request("/session", sessionInit(), "203.0.113.8")).status).toBe(200);
    expect(JSON.parse(lines[2]!)).toMatchObject({ route: "/api/v1/session", status: 429, errorCode: "rate_limited", limitScope: "burst" });
  });

  test("로그에 Turnstile 토큰 · 세션 토큰 · 주소가 없다", async () => {
    const { request, lines } = app();
    const res = await request("/session", sessionInit("turnstile-marker-5d1e"), "203.0.113.77");
    const { sessionToken } = (await res.json()) as { sessionToken: string };
    const log = lines.join("\n");
    for (const hidden of ["turnstile-marker-5d1e", sessionToken, "203.0.113.77", DEVICE]) expect(log).not.toContain(hidden);
    expect(JSON.parse(lines[0]!)).toMatchObject({ route: "/api/v1/session", status: 200 });
  });
});

describe("세션 확인 (POST /chat)", () => {
  test("토큰이 없으면 401 이고 제공자를 부르지 않는다", async () => {
    const { chat } = app();
    await expectError(await chat({ "X-Device-Id": DEVICE }), 401, "session_required");
    expect(fake.requests).toHaveLength(0);
  });

  test("만료된 토큰 → 401. 만료 직전까지는 된다", async () => {
    const { chat, setNow } = app();
    setNow(new Date(FIXED_NOW.getTime() + SESSION_TTL_SECONDS * 1000 - 1000));
    expect((await chat()).status).toBe(200);
    setNow(new Date(FIXED_NOW.getTime() + SESSION_TTL_SECONDS * 1000));
    await expectError(await chat(), 401, "session_required");
  });

  test("다른 기기 id 로 받은 토큰 → 401", async () => {
    const { chat } = app();
    const stolen = authHeaders(OTHER_DEVICE)["X-Session-Token"]!;
    await expectError(await chat({ "X-Device-Id": DEVICE, "X-Session-Token": stolen }), 401, "session_required");
  });

  test("지어낸 토큰 → 401", async () => {
    const { chat } = app();
    for (const token of ["abc", "s1.9999999999.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", ""]) {
      await expectError(await chat({ "X-Device-Id": DEVICE, "X-Session-Token": token }), 401, "session_required");
    }
    expect(fake.requests).toHaveLength(0);
  });

  test("입력이 틀려도 세션을 먼저 본다 (401 이 400 보다 먼저)", async () => {
    const { request } = app();
    const res = await request("/chat", postJson('{"personaId": "nobody"', { "X-Device-Id": DEVICE }));
    await expectError(res, 401, "session_required");
  });

  test("위기 메시지도 세션이 없으면 서버가 답하지 않는다 (브라우저가 같은 감지로 카드를 띄운다, P4)", async () => {
    const { chat } = app();
    await expectError(await chat({ "X-Device-Id": DEVICE }, CRISIS), 401, "session_required");
  });
});

describe("사용 한도 (POST /chat)", () => {
  test("기기당 하루: 한도 + 1 번째는 429 (scope · retryAt · Retry-After)", async () => {
    const { chat, lines } = app({ limits: { perDevicePerDay: 3 } });
    for (let i = 0; i < 3; i++) expect((await chat()).status).toBe(200);
    const res = await chat();
    // FIXED_NOW(한국 시간 12:00)에서 다음 한국 시간 자정까지 12시간
    expect(res.headers.get("retry-after")).toBe(String(12 * 3600));
    const error = await expectError(res, 429, "rate_limited");
    expect(error).toMatchObject({ scope: "device", retryAt: "2026-12-26T15:00:00.000Z" });
    expect(fake.requests).toHaveLength(3);
    expect(JSON.parse(lines.at(-1)!)).toMatchObject({ status: 429, errorCode: "rate_limited", limitScope: "device", personaId: "growth" });

    expect((await chat(authHeaders(OTHER_DEVICE))).status).toBe(200);
  });

  test("날짜가 바뀌면 다시 된다", async () => {
    const { chat, setNow } = app({ limits: { perDevicePerDay: 1 } });
    expect((await chat()).status).toBe(200);
    expect((await chat()).status).toBe(429);
    const nextDay = new Date("2026-12-26T15:00:01.000Z");
    setNow(nextDay);
    expect((await chat(authHeaders(DEVICE, nextDay))).status).toBe(200);
  });

  test("IP당 하루: 기기를 바꿔도 같은 회선이면 429 (scope ip)", async () => {
    const { chat } = app({ limits: { perIpPerDay: 2 } });
    expect((await chat(authHeaders(DEVICE))).status).toBe(200);
    expect((await chat(authHeaders(OTHER_DEVICE))).status).toBe(200);
    const third = crypto.randomUUID();
    expect((await expectError(await chat(authHeaders(third)), 429, "rate_limited")).scope).toBe("ip");
    expect((await chat(authHeaders(third), body.message, "203.0.113.8")).status).toBe(200);
  });

  test("전체 하루 상한: scope global, 다시 쓸 수 있는 시각은 다음 UTC 자정", async () => {
    const { chat } = app({ limits: { globalPerDay: 2 } });
    expect((await chat(authHeaders(DEVICE), body.message, "203.0.113.1")).status).toBe(200);
    expect((await chat(authHeaders(OTHER_DEVICE), body.message, "203.0.113.2")).status).toBe(200);
    const error = await expectError(await chat(authHeaders(crypto.randomUUID()), body.message, "203.0.113.3"), 429, "rate_limited");
    expect(error).toMatchObject({ scope: "global", retryAt: "2026-12-27T00:00:00.000Z" });
  });

  test("분당: scope burst, 1분 뒤에 풀린다", async () => {
    const { chat, setNow } = app({ limits: { perDevicePerMinute: 2 } });
    expect((await chat()).status).toBe(200);
    expect((await chat()).status).toBe(200);
    const error = await expectError(await chat(), 429, "rate_limited");
    expect(error).toMatchObject({ scope: "burst", retryAt: new Date(FIXED_NOW.getTime() + 60_000).toISOString() });
    setNow(new Date(FIXED_NOW.getTime() + 60_000));
    expect((await chat()).status).toBe(200);
  });

  test("동시에 여러 번 보내도 한도를 넘지 못한다", async () => {
    const { chat } = app({ limits: { perDevicePerDay: 30 } });
    const responses = await Promise.all(Array.from({ length: 80 }, () => chat()));
    const statuses = responses.map((r) => r.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(30);
    expect(statuses.filter((s) => s === 429)).toHaveLength(50);
    await Promise.all(responses.filter((r) => r.status === 200).map(finish));
    expect(fake.requests).toHaveLength(30);
  });

  test("입력이 틀린 요청은 세지 않는다", async () => {
    const { chat, request } = app({ limits: { perDevicePerDay: 1 } });
    for (let i = 0; i < 3; i++) {
      expect((await request("/chat", postJson(JSON.stringify({ ...body, typeCode: "XXXX" }), authHeaders()))).status).toBe(400);
      expect((await chat(authHeaders(), "가".repeat(chatLimits.message.maxChars + 1))).status).toBe(400);
    }
    expect((await chat()).status).toBe(200);
  });

  test("방문자 주소: 헤더를 정해 두면 그 값으로 세고, 정하지 않으면 헤더를 믿지 않는다", async () => {
    const forwarded = (ip: string, deviceId: string) => ({ ...authHeaders(deviceId), "CF-Connecting-IP": ip });
    const trusting = app({ limits: { perIpPerDay: 1 }, clientIpHeader: "cf-connecting-ip" });
    expect((await trusting.chat(forwarded("198.51.100.1", DEVICE), body.message, "127.0.0.1")).status).toBe(200);
    expect((await trusting.chat(forwarded("198.51.100.2", OTHER_DEVICE), body.message, "127.0.0.1")).status).toBe(200);
    expect((await trusting.chat(forwarded("198.51.100.1", crypto.randomUUID()), body.message, "127.0.0.1")).status).toBe(429);

    const plain = app({ limits: { perIpPerDay: 1 } });
    expect((await plain.chat(forwarded("198.51.100.1", DEVICE), body.message, "203.0.113.9")).status).toBe(200);
    // 헤더만 바꿔도 연결한 쪽 주소가 같으면 같은 회선이다
    expect((await plain.chat(forwarded("198.51.100.2", OTHER_DEVICE), body.message, "203.0.113.9")).status).toBe(429);
  });
});

describe("실패한 요청은 되돌린다 (P8)", () => {
  test("제공자가 답하지 못한 요청(503)은 횟수에서 빠진다", async () => {
    const { chat } = app({ limits: { perDevicePerDay: 2 } });
    fake.behave({ kind: "status", status: 500 });
    for (let i = 0; i < 4; i++) expect((await chat()).status).toBe(503);
    fake.behave({ kind: "reply", chunks: ["네."] });
    expect((await chat()).status).toBe(200);
    expect((await chat()).status).toBe(200);
    expect((await chat()).status).toBe(429);
  });

  test("받다가 끊긴 답변(error 이벤트)도 빠진다", async () => {
    const { chat } = app({ limits: { perDevicePerDay: 1 } });
    fake.behave({ kind: "cut", chunks: ["말하다가 "] });
    for (let i = 0; i < 3; i++) expect((await finish(await chat())).last?.event).toBe("error");
    fake.behave({ kind: "reply", chunks: ["네."] });
    expect((await finish(await chat())).last?.event).toBe("done");
    expect((await chat()).status).toBe(429);
  });

  test("위기 메시지에 고정 안내로 답한 것(제공자 실패)도 빠진다", async () => {
    const { chat } = app({ limits: { perDevicePerDay: 1 } });
    fake.behave({ kind: "status", status: 500 });
    for (let i = 0; i < 3; i++) {
      expect((await finish(await chat(authHeaders(), CRISIS))).last?.data.providerId).toBe("fallback");
    }
    fake.behave({ kind: "reply", chunks: ["네."] });
    expect((await chat()).status).toBe(200);
  });
});

describe("위기 안내는 한도보다 먼저다", () => {
  test.each([
    ["기기당 하루", { perDevicePerDay: 1 }],
    ["IP당 하루", { perIpPerDay: 1 }],
    ["전체 상한", { globalPerDay: 1 }],
    ["분당", { perDevicePerMinute: 1 }],
  ])("%s 한도를 넘어도 위기 메시지에는 고정 안내가 온다 (모델은 부르지 않는다)", async (_name, limits) => {
    const { chat, lines } = app({ limits });
    expect((await chat()).status).toBe(200);
    expect((await chat()).status).toBe(429);
    fake.requests.length = 0;

    const res = await chat(authHeaders(), CRISIS);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    // 고정 안내의 스트림도 중간에서 묶이지 않게 한다
    expect(res.headers.get("cache-control")).toBe("no-store, no-transform");
    const { events, text, last } = await finish(res);
    expect(events.map((e) => e.event)).toEqual(["delta", "done"]);
    expect(text).toContain("109");
    const done = ChatDoneSchema.strict().parse(last?.data);
    expect(done).toMatchObject({ providerId: "fallback", safety: { crisis: true } });
    expect(done.safety.resources.length).toBeGreaterThanOrEqual(4);
    expect(fake.requests).toHaveLength(0);
    expect(JSON.parse(lines.at(-1)!)).toMatchObject({ status: 200, providerId: "fallback" });
    expect(JSON.parse(lines.at(-1)!).limitScope).toBeDefined();
  });
});

describe("카운터 파일에 상담 내용이 없다 (완료 기준 7)", () => {
  test("메시지 · 답변 · 기기 id · 주소 · 세션 토큰을 보낸 뒤 파일에서 찾는다", async () => {
    const dir = mkdtempSync(join(tmpdir(), "api-usage-"));
    try {
      const marker = "표시-카운터에없어야함-3e9a";
      const replyMarker = "표시-답변-a41c";
      fake.behave({ kind: "reply", chunks: [replyMarker] });
      const made = app({ usagePath: join(dir, "usage.sqlite"), limits: { perDevicePerDay: 2 } });
      await finish(await made.chat(authHeaders(), `${marker} ${CRISIS}`, "203.0.113.55"));
      await finish(await made.chat(authHeaders(), marker, "203.0.113.55"));
      expect((await made.chat(authHeaders(), marker, "203.0.113.55")).status).toBe(429);
      made.usage.close();

      const bytes = readdirSync(dir).map((f) => readFileSync(join(dir, f))).reduce((a, b) => Buffer.concat([a, b]));
      for (const hidden of [marker, replyMarker, "죽고", DEVICE, "203.0.113.55", authHeaders()["X-Session-Token"]!, "growth", "INFP"]) {
        expect(bytes.includes(Buffer.from(hidden, "utf-8"))).toBe(false);
      }
      expect(bytes.length).toBeGreaterThan(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("설정값 (data/chat-limits.json)", () => {
  test("무료 한도 안에서 시작한다: 전체 상한 × 한 건의 뉴런이 하루 무료 한도를 넘지 않는다", () => {
    // 길게 이어진 대화 한 건 약 58뉴런 (stage2_plan.md 2-2 실측), 무료 한도 하루 10,000뉴런
    expect(chatLimits.usage.globalPerDay * 58.2).toBeLessThanOrEqual(10_000);
    expect(chatLimits.usage).toEqual({ perDevicePerDay: 30, perIpPerDay: 100, perDevicePerMinute: 6, globalPerDay: 170 });
  });
});
