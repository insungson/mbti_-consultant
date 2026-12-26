// 상담 API 호출 모듈 (docs/plan/stage2_plan.md 2-4)
// 끝났다고 보는 기준: SSE 조각이 잘려 와도, 중간에 끊겨도 맞게 처리한다.
import { describe, expect, test } from "bun:test";
import { createChatClient, type ChatClientDeps, type ChatOutcome, type ChatRequest } from "../lib/chatApi";
import { chatErrorView } from "../lib/chatErrors";
import type { CrisisResource } from "../lib/chatSafety";

const DEVICE = "3f2b8c1e-9d4a-4b7c-8e21-0a1b2c3d4e5f";
const NOW = Date.parse("2026-12-27T03:00:00.000Z");
const RESOURCES: CrisisResource[] = [
  { name: "자살예방상담전화", contact: "109", use: "자살 생각·위기 상담", actions: [{ type: "tel", value: "109", label: "전화" }] },
];
const SERVER_RESOURCES: CrisisResource[] = [{ name: "서버가 준 곳", contact: "1577-0199", use: "위기 전반" }];
const SAFETY = { keywords: ["죽고 싶"], resources: RESOURCES };
const CRISIS = "이제 그만 죽고싶어요";
const request: ChatRequest = { personaId: "growth", typeCode: "INFP", message: "요즘 잠이 잘 안 와요.", history: [] };

const encoder = new TextEncoder();
const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
const noSafety = { crisis: false, resources: [] };
const done = (extra: Record<string, unknown> = {}) =>
  sse("done", { safety: noSafety, promptVersion: "2.7.0", providerId: "cloudflare", finishReason: "stop", ...extra });
const REPLY = ["네, ", "천천히 ", "들을게요 🌱"];
const FULL = REPLY.map((text) => sse("delta", { text })).join("") + done();

/** 바이트를 정한 자리에서 잘라 보내는 응답. fail 이 있으면 다 보낸 뒤 흐름을 오류로 끝낸다 */
function streamResponse(text: string, cuts: number[] = [], fail?: Error): Response {
  const bytes = encoder.encode(text);
  const edges = [0, ...cuts, bytes.length];
  let index = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index < edges.length - 1) {
        controller.enqueue(bytes.slice(edges[index], edges[index + 1]));
        index += 1;
      } else if (fail) controller.error(fail);
      else controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

const jsonError = (status: number, error: Record<string, unknown>) => Response.json({ error: { message: "설명", ...error } }, { status });
const sessionOk = (token = "s1.token", expiresAt = NOW + 3600_000) =>
  Response.json({ sessionToken: token, expiresAt: new Date(expiresAt).toISOString() });

interface Call {
  path: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/** 경로마다 정해 둔 응답을 차례로 돌려주는 가짜 fetch */
function setup(script: { session?: (() => Response)[]; chat?: (() => Response | Promise<Response>)[] }, overrides: Partial<ChatClientDeps> = {}) {
  const calls: Call[] = [];
  const turnstile: string[] = [];
  const state = { now: NOW };
  const queues = { "/session": [...(script.session ?? [() => sessionOk()])], "/chat": [...(script.chat ?? [])] };
  const client = createChatClient({
    deviceId: () => DEVICE,
    turnstileToken: async () => {
      turnstile.push(`turnstile-${turnstile.length + 1}`);
      return turnstile.at(-1)!;
    },
    safety: SAFETY,
    baseUrl: "",
    now: () => state.now,
    fetch: async (input, init) => {
      const path = input as "/session" | "/chat";
      calls.push({
        path,
        headers: Object.fromEntries(new Headers(init?.headers).entries()),
        body: JSON.parse(String(init?.body)),
      });
      if (init?.signal?.aborted) throw new DOMException("끊음", "AbortError");
      const queue = queues[path];
      const next = queue.length > 1 ? queue.shift()! : queue[0];
      if (!next) throw new Error(`준비하지 않은 호출: ${path}`);
      return next();
    },
    ...overrides,
  });
  return { client, calls, turnstile, state, paths: () => calls.map((call) => call.path) };
}

const expectError = (outcome: ChatOutcome) => {
  if (outcome.status !== "error") throw new Error(`오류여야 한다: ${JSON.stringify(outcome)}`);
  return outcome;
};

describe("보내는 요청", () => {
  test("세션을 받고(기기 id + 봇 확인 토큰) 그 토큰으로 대화를 보낸다", async () => {
    const { client, calls, turnstile } = setup({ chat: [() => streamResponse(FULL)] });
    const outcome = await client.send({ ...request, personaId: "relationship", partnerTypeCode: "ENFJ", history: [
      { role: "user", content: "앞 질문" },
      { role: "assistant", content: "앞 답변" },
    ] });
    expect(outcome).toEqual({ status: "done", reply: REPLY.join(""), crisis: false, resources: [], cutShort: false });
    expect(turnstile).toEqual(["turnstile-1"]);
    expect(calls[0]).toEqual({
      path: "/session",
      headers: { "content-type": "application/json", "x-device-id": DEVICE },
      body: { turnstileToken: "turnstile-1" },
    });
    expect(calls[1]).toEqual({
      path: "/chat",
      headers: { "content-type": "application/json", accept: "text/event-stream", "x-device-id": DEVICE, "x-session-token": "s1.token" },
      body: {
        personaId: "relationship",
        typeCode: "INFP",
        message: request.message,
        history: [
          { role: "user", content: "앞 질문" },
          { role: "assistant", content: "앞 답변" },
        ],
        partnerTypeCode: "ENFJ",
      },
    });
  });

  test("이력이 없고 상대 유형이 없으면 그 칸을 보내지 않는다", async () => {
    const { client, calls } = setup({ chat: [() => streamResponse(FULL)] });
    await client.send(request);
    expect(calls[1]!.body).toEqual({ personaId: "growth", typeCode: "INFP", message: request.message });
  });

  test("기본 주소는 같은 사이트의 /api/v1 이다", async () => {
    const paths: string[] = [];
    const client = createChatClient({
      deviceId: () => DEVICE,
      turnstileToken: async () => "t",
      safety: SAFETY,
      fetch: async (input) => {
        paths.push(input);
        return input.endsWith("/session") ? sessionOk() : streamResponse(FULL);
      },
    });
    await client.send(request);
    expect(paths).toEqual(["/api/v1/session", "/api/v1/chat"]);
  });
});

describe("세션", () => {
  test("받아 둔 세션을 다시 쓴다 (봇 확인은 한 번)", async () => {
    const { client, paths, turnstile } = setup({ chat: [() => streamResponse(FULL)] });
    for (let i = 0; i < 3; i++) expect((await client.send(request)).status).toBe("done");
    expect(paths()).toEqual(["/session", "/chat", "/chat", "/chat"]);
    expect(turnstile).toHaveLength(1);
  });

  test("만료가 가까우면 보내기 전에 새로 받는다", async () => {
    const { client, paths, state, calls } = setup({
      session: [() => sessionOk("first"), () => sessionOk("second", NOW + 2 * 3600_000)],
      chat: [() => streamResponse(FULL)],
    });
    await client.send(request);
    state.now = NOW + 3600_000 - 31_000;
    await client.send(request);
    expect(paths()).toEqual(["/session", "/chat", "/chat"]);
    state.now = NOW + 3600_000 - 29_000;
    await client.send(request);
    expect(paths().slice(3)).toEqual(["/session", "/chat"]);
    expect(calls.at(-1)!.headers["x-session-token"]).toBe("second");
  });

  test("서버가 만료됐다고 하면(401) 새로 받아 한 번 더 보낸다", async () => {
    const { client, paths, turnstile, calls } = setup({
      session: [() => sessionOk("old"), () => sessionOk("new")],
      chat: [() => jsonError(401, { code: "session_required" }), () => streamResponse(FULL)],
    });
    const seen: string[] = [];
    const outcome = await client.send(request, { onText: (text) => seen.push(text) });
    expect(outcome.status).toBe("done");
    expect(paths()).toEqual(["/session", "/chat", "/session", "/chat"]);
    expect(turnstile).toEqual(["turnstile-1", "turnstile-2"]);
    expect(calls.map((call) => call.headers["x-session-token"] ?? "(없음)")).toEqual(["(없음)", "old", "(없음)", "new"]);
    expect(seen.at(-1)).toBe(REPLY.join(""));
  });

  test("새로 받아도 401 이면 더 돌지 않고 오류로 끝낸다", async () => {
    const { client, paths } = setup({ chat: [() => jsonError(401, { code: "session_required" })] });
    const outcome = expectError(await client.send(request));
    expect(outcome.error).toEqual({ code: "session_required" });
    expect(paths()).toEqual(["/session", "/chat", "/session", "/chat"]);
    expect(chatErrorView(outcome.error)).toMatchObject({ kind: "provider", canRetry: true });
  });

  test("봇 확인을 통과하지 못하면(403) 대화를 보내지 않는다", async () => {
    const { client, paths } = setup({ session: [() => jsonError(403, { code: "verification_failed" })] });
    expect(expectError(await client.send(request)).error).toEqual({ code: "verification_failed" });
    expect(paths()).toEqual(["/session"]);
  });

  test("봇 확인 토큰을 받지 못하면 서버를 부르지 않는다", async () => {
    const { client, paths } = setup({}, { turnstileToken: () => Promise.reject(new Error("위젯 오류")) });
    expect(expectError(await client.send(request)).error).toEqual({ code: "verification_unavailable" });
    expect(paths()).toEqual([]);
  });

  test("세션 응답의 모양이 다르면 오류", async () => {
    for (const body of [{}, { sessionToken: "t" }, { sessionToken: "t", expiresAt: "언젠가" }, { sessionToken: 1, expiresAt: new Date(NOW).toISOString() }]) {
      const { client, paths } = setup({ session: [() => Response.json(body)] });
      expect(expectError(await client.send(request)).error).toEqual({ code: "internal" });
      expect(paths()).toEqual(["/session"]);
    }
  });

  test("기기 id 가 바뀌면 세션을 새로 받는다", async () => {
    let device = DEVICE;
    const { client, paths } = setup({ chat: [() => streamResponse(FULL)] }, { deviceId: () => device });
    await client.send(request);
    device = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d";
    await client.send(request);
    expect(paths()).toEqual(["/session", "/chat", "/session", "/chat"]);
  });
});

describe("답변 읽기 (SSE)", () => {
  test("글자가 올 때마다 지금까지의 답변을 넘긴다", async () => {
    const { client } = setup({ chat: [() => streamResponse(FULL)] });
    const seen: string[] = [];
    await client.send(request, { onText: (text) => seen.push(text) });
    expect(seen).toEqual(["네, ", "네, 천천히 ", "네, 천천히 들을게요 🌱"]);
  });

  test("어느 바이트에서 잘려 와도 같은 답변이다 (한글 · 이모지의 가운데 포함)", async () => {
    const length = encoder.encode(FULL).length;
    for (let cut = 1; cut < length; cut++) {
      const { client } = setup({ chat: [() => streamResponse(FULL, [cut])] });
      const seen: string[] = [];
      const outcome = await client.send(request, { onText: (text) => seen.push(text) });
      expect(outcome, `자른 자리 ${cut}`).toEqual({ status: "done", reply: REPLY.join(""), crisis: false, resources: [], cutShort: false });
      expect(seen, `자른 자리 ${cut}`).toEqual(["네, ", "네, 천천히 ", "네, 천천히 들을게요 🌱"]);
    }
  });

  test("한 바이트씩 와도 같다", async () => {
    const length = encoder.encode(FULL).length;
    const { client } = setup({ chat: [() => streamResponse(FULL, Array.from({ length: length - 1 }, (_, i) => i + 1))] });
    expect(await client.send(request)).toMatchObject({ status: "done", reply: REPLY.join("") });
  });

  test("done 없이 닫히면 끊긴 것이다: 받은 글자를 버리고 오류로 돌려준다", async () => {
    const partial = sse("delta", { text: "말하다가 " });
    for (const text of [partial, partial + "event: done\ndata: {\"safety\"", ""]) {
      const { client } = setup({ chat: [() => streamResponse(text)] });
      const outcome = expectError(await client.send(request));
      expect(outcome).toEqual({ status: "error", error: { code: "network" }, crisis: false, resources: [] });
      expect("reply" in outcome).toBe(false);
    }
  });

  test("받다가 연결이 오류로 끝나도 같다", async () => {
    const { client } = setup({ chat: [() => streamResponse(sse("delta", { text: "말하다가 " }), [], new Error("연결 끊김"))] });
    expect(await client.send(request)).toEqual({ status: "error", error: { code: "network" }, crisis: false, resources: [] });
  });

  test("error 이벤트: 받은 글자를 버리고 서버의 코드를 돌려준다", async () => {
    const text = sse("delta", { text: "말하다가 " }) + sse("error", { error: { code: "provider_unavailable", message: "설명" }, safety: noSafety });
    const { client } = setup({ chat: [() => streamResponse(text)] });
    const outcome = expectError(await client.send(request));
    expect(outcome).toEqual({ status: "error", error: { code: "provider_unavailable" }, crisis: false, resources: [] });
    expect(chatErrorView(outcome.error)).toEqual({ kind: "provider", canRetry: true, trackKind: "provider" });
  });

  test("최대 길이에서 잘린 답변은 표시해 준다", async () => {
    const { client } = setup({ chat: [() => streamResponse(sse("delta", { text: "길게 말하다가" }) + done({ finishReason: "length" }))] });
    expect(await client.send(request)).toMatchObject({ status: "done", cutShort: true });
  });

  test("모르는 이벤트와 모르는 칸은 지나친다 (계약은 더하기만 한다)", async () => {
    const text = ": 주석\n\n" + sse("ping", { t: 1 }) + sse("delta", { text: "네.", extra: 1 }) + sse("usage", { tokens: 3 }) + done({ newField: true });
    const { client } = setup({ chat: [() => streamResponse(text)] });
    expect(await client.send(request)).toEqual({ status: "done", reply: "네.", crisis: false, resources: [], cutShort: false });
  });

  test("읽을 수 없는 data · 글자 없이 끝난 답변은 오류", async () => {
    const broken = setup({ chat: [() => streamResponse(sse("delta", { text: "네" }) + "event: delta\ndata: {oops\n\n" + done())] });
    expect(expectError(await broken.client.send(request)).error).toEqual({ code: "network" });
    const empty = setup({ chat: [() => streamResponse(sse("delta", { text: "  " }) + done())] });
    expect(expectError(await empty.client.send(request)).error).toEqual({ code: "internal" });
  });
});

describe("스트림을 열기 전의 오류 (JSON)", () => {
  test.each([
    [429, { code: "rate_limited", scope: "device", retryAt: "2026-12-27T15:00:00.000Z" }, { kind: "dailyLimit", canRetry: false, trackKind: "limit", retryAt: "2026-12-27T15:00:00.000Z" }],
    [429, { code: "rate_limited", scope: "ip", retryAt: "2026-12-27T15:00:00.000Z" }, { kind: "dailyLimit", canRetry: false, trackKind: "limit", retryAt: "2026-12-27T15:00:00.000Z" }],
    [429, { code: "rate_limited", scope: "global", retryAt: "2026-12-28T00:00:00.000Z" }, { kind: "globalLimit", canRetry: false, trackKind: "limit", retryAt: "2026-12-28T00:00:00.000Z" }],
    [429, { code: "rate_limited", scope: "burst", retryAt: "2026-12-27T03:01:00.000Z" }, { kind: "burstLimit", canRetry: true, trackKind: "limit", retryAt: "2026-12-27T03:01:00.000Z" }],
    [429, { code: "rate_limited", scope: "새한도" }, { kind: "dailyLimit", canRetry: false, trackKind: "limit" }],
    [400, { code: "message_too_long", max: 500 }, { kind: "tooLong", canRetry: false, trackKind: "provider", max: 500 }],
    [400, { code: "invalid_request" }, { kind: "provider", canRetry: true, trackKind: "provider" }],
    [503, { code: "provider_unavailable" }, { kind: "provider", canRetry: true, trackKind: "provider" }],
    [500, { code: "internal" }, { kind: "provider", canRetry: true, trackKind: "provider" }],
    [418, { code: "나중에_생긴_코드" }, { kind: "provider", canRetry: true, trackKind: "provider" }],
  ])("%i %o → %o", async (status, error, view) => {
    const { client, paths } = setup({ chat: [() => jsonError(status, error)] });
    const outcome = expectError(await client.send(request));
    expect(outcome.error).toEqual(error);
    expect(outcome.crisis).toBe(false);
    expect(chatErrorView(outcome.error)).toEqual(view as ReturnType<typeof chatErrorView>);
    expect(paths()).toEqual(["/session", "/chat"]);
  });

  test("서버의 설명(message)은 화면으로 가져가지 않는다", async () => {
    const { client } = setup({ chat: [() => jsonError(503, { code: "provider_unavailable", message: "개발자용 설명" })] });
    expect(JSON.stringify(await client.send(request))).not.toContain("개발자용 설명");
  });

  test("JSON 이 아닌 오류 응답(중간 서버의 502 등) · 모양이 다른 응답은 internal", async () => {
    for (const response of [
      () => new Response("<html>Bad Gateway</html>", { status: 502, headers: { "Content-Type": "text/html" } }),
      () => Response.json({ message: "no error key" }, { status: 500 }),
      () => Response.json({ ok: true }),
      () => new Response("data: x\n\n", { status: 200, headers: { "Content-Type": "text/plain" } }),
    ]) {
      const { client } = setup({ chat: [response] });
      expect(expectError(await client.send(request)).error).toEqual({ code: "internal" });
    }
  });

  test("서버에 닿지 못하면 network", async () => {
    const offline = setup({}, { fetch: () => Promise.reject(new TypeError("Failed to fetch")) });
    expect(await offline.client.send(request)).toEqual({ status: "error", error: { code: "network" }, crisis: false, resources: [] });
    const chatDown = setup({ chat: [() => Promise.reject(new TypeError("Failed to fetch"))] });
    expect(expectError(await chatDown.client.send(request)).error).toEqual({ code: "network" });
  });
});

describe("위기 안내는 어떤 오류보다 먼저다 (P4)", () => {
  const crisisRequest = { ...request, message: CRISIS };

  test("서버에 닿지 못해도 위기 키워드가 있으면 카드에 쓸 자원이 같이 온다", async () => {
    const { client } = setup({}, { fetch: () => Promise.reject(new TypeError("Failed to fetch")) });
    expect(await client.send(crisisRequest)).toEqual({ status: "error", error: { code: "network" }, crisis: true, resources: RESOURCES });
  });

  test.each([
    ["봇 확인 실패", { session: [() => jsonError(403, { code: "verification_failed" })] }],
    ["봇 확인을 할 수 없음", { session: [() => jsonError(503, { code: "verification_unavailable" })] }],
    ["한도 초과", { chat: [() => jsonError(429, { code: "rate_limited", scope: "device" })] }],
    ["제공자 실패", { chat: [() => jsonError(503, { code: "provider_unavailable" })] }],
    ["중간 서버 오류", { chat: [() => new Response("x", { status: 502 })] }],
    ["받다가 끊김", { chat: [() => streamResponse(sse("delta", { text: "말하다가" }))] }],
  ])("%s", async (_name, script) => {
    const { client } = setup(script);
    expect(await client.send(crisisRequest)).toMatchObject({ status: "error", crisis: true, resources: RESOURCES });
    const ordinary = setup(script);
    expect(await ordinary.client.send(request)).toMatchObject({ status: "error", crisis: false, resources: [] });
  });

  test("서버가 위기라고 하면 브라우저가 못 봤어도 위기다. 자원은 서버가 준 것을 쓴다", async () => {
    const safety = { crisis: true, resources: SERVER_RESOURCES };
    const ok = setup({ chat: [() => streamResponse(sse("delta", { text: "곁에 있을게요." }) + done({ safety, providerId: "fallback" }))] });
    expect(await ok.client.send(request)).toEqual({ status: "done", reply: "곁에 있을게요.", crisis: true, resources: SERVER_RESOURCES, cutShort: false });
    const cut = setup({ chat: [() => streamResponse(sse("error", { error: { code: "provider_unavailable", message: "설명" }, safety }))] });
    expect(await cut.client.send(request)).toEqual({ status: "error", error: { code: "provider_unavailable" }, crisis: true, resources: SERVER_RESOURCES });
  });

  test("서버가 위기가 아니라고 해도 브라우저가 봤으면 위기다 (웹과 서버의 키워드가 어긋났을 때)", async () => {
    const { client } = setup({ chat: [() => streamResponse(sse("delta", { text: "네." }) + done())] });
    expect(await client.send(crisisRequest)).toMatchObject({ status: "done", crisis: true, resources: RESOURCES });
  });

  test("서버가 위기라는데 자원이 비어 오면 가진 것을 쓴다", async () => {
    const { client } = setup({ chat: [() => streamResponse(sse("delta", { text: "네." }) + done({ safety: { crisis: true, resources: [] } }))] });
    expect(await client.send(request)).toMatchObject({ status: "done", crisis: true, resources: RESOURCES });
  });
});

describe("끊기", () => {
  test("보내기 전에 끊으면 aborted", async () => {
    const { client } = setup({ chat: [() => streamResponse(FULL)] });
    const controller = new AbortController();
    controller.abort();
    expect(await client.send(request, { signal: controller.signal })).toEqual({ status: "aborted" });
  });

  test("받는 중에 끊으면 aborted 이고 그 뒤로 글자를 넘기지 않는다", async () => {
    const controller = new AbortController();
    const body = new ReadableStream<Uint8Array>({
      start(streamController) {
        streamController.enqueue(encoder.encode(sse("delta", { text: "네, " })));
        controller.signal.addEventListener("abort", () => streamController.error(new DOMException("끊음", "AbortError")));
      },
    });
    const { client } = setup({ chat: [() => new Response(body, { headers: { "Content-Type": "text/event-stream" } })] });
    const seen: string[] = [];
    const outcome = await client.send(request, {
      signal: controller.signal,
      onText: (text) => {
        seen.push(text);
        controller.abort();
      },
    });
    expect(outcome).toEqual({ status: "aborted" });
    expect(seen).toEqual(["네, "]);
  });

  test("위기 메시지여도 끊은 것은 끊은 것이다 (화면을 떠났다)", async () => {
    const { client } = setup({ chat: [() => streamResponse(FULL)] });
    const controller = new AbortController();
    controller.abort();
    expect(await client.send({ ...request, message: CRISIS }, { signal: controller.signal })).toEqual({ status: "aborted" });
  });

  test("봇 확인을 기다리다 끊어도 aborted", async () => {
    const controller = new AbortController();
    const { client, paths } = setup(
      {},
      {
        turnstileToken: (signal) =>
          new Promise((_resolve, reject) => signal?.addEventListener("abort", () => reject(new DOMException("끊음", "AbortError")))),
      },
    );
    const pending = client.send(request, { signal: controller.signal });
    controller.abort();
    expect(await pending).toEqual({ status: "aborted" });
    expect(paths()).toEqual([]);
  });
});
