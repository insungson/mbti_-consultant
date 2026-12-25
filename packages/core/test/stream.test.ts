// 스트리밍 제공자 호출 · 스트리밍 상담 (docs/plan/stage2_plan.md 2-2). Cloudflare 는 부르지 않는다
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { prepareAdvice, streamAdvice } from "../src/chatbot";
import {
  ProviderError,
  buildRequestBody,
  requiredEnvNames,
  streamWithFailover,
  type ChatStreamEvent,
} from "../src/chatbot/providerChain";
import type { AdviceEvent, ChatMessage, ProvidersFile } from "../src/chatbot/types";
import { FAKE_ENV, providersFor, startFakeProvider } from "./fakeProvider";

const fake = startFakeProvider();
const second = startFakeProvider();
afterAll(async () => {
  await fake.stop();
  await second.stop();
});
beforeEach(() => {
  fake.requests.length = 0;
  second.requests.length = 0;
  fake.behave({ kind: "reply", chunks: ["안녕", "하세요."] });
  second.behave({ kind: "reply", chunks: ["두 번째 ", "제공자"] });
});

const MESSAGES: ChatMessage[] = [
  { role: "system", content: "시스템" },
  { role: "user", content: "안녕하세요" },
];
const realFile = JSON.parse(
  readFileSync(join(import.meta.dir, "..", "..", "..", "data", "ai-providers.json"), "utf-8"),
) as ProvidersFile;

async function run(file: ProvidersFile, opts: { signal?: AbortSignal; env?: Record<string, string> } = {}) {
  const events: ChatStreamEvent[] = [];
  let error: ProviderError | undefined;
  try {
    for await (const event of streamWithFailover(MESSAGES, file, { env: FAKE_ENV, ...opts })) events.push(event);
  } catch (e) {
    if (!(e instanceof ProviderError)) throw e;
    error = e;
  }
  const text = events.map((e) => (e.type === "delta" ? e.text : "")).join("");
  return { events, text, error, end: events.find((e) => e.type === "end") };
}

/** 제공자 둘: 첫째가 fake, 둘째가 second */
function twoProviders(): ProvidersFile {
  const a = providersFor(fake);
  const b = providersFor(second);
  return { ...a, providers: [a.providers[0]!, { ...b.providers[0]!, id: "second", priority: 2 }] };
}

describe("제공자 설정 (data/ai-providers.json)", () => {
  test("Cloudflare Workers AI 하나이고 폴백은 없다", () => {
    expect(realFile.providers.filter((p) => p.enabled).map((p) => p.id)).toEqual(["cloudflare"]);
    expect(realFile.providers[0]?.model).toBe("@cf/google/gemma-4-26b-a4b-it");
  });

  test("평가 때의 값 그대로: temperature 0.7 · 최대 1,024 · 생각 끔", () => {
    expect(realFile.request.temperature).toBe(0.7);
    expect(realFile.request.maxTokens).toBe(1024);
    expect(realFile.providers[0]?.extraBody).toEqual({ chat_template_kwargs: { enable_thinking: false } });
  });

  test("필요한 환경변수는 계정 id 와 키", () => {
    expect(requiredEnvNames(realFile)).toEqual(["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN"]);
  });

  test("설정 파일에 키 값이 없다", () => {
    const raw = JSON.stringify(realFile);
    expect(raw).not.toMatch(/Bearer|sk-|[A-Za-z0-9_-]{32,}/);
  });
});

describe("스트리밍 호출", () => {
  test("글자 조각을 순서대로 주고 끝난 이유 · 토큰 수로 맺는다", async () => {
    fake.behave({ kind: "reply", chunks: ["가", "나다", "라."], usage: { prompt_tokens: 4812, completion_tokens: 150 } });
    const { events, text, end, error } = await run(providersFor(fake));
    expect(error).toBeUndefined();
    expect(text).toBe("가나다라.");
    expect(events.slice(0, 3)).toEqual([
      { type: "delta", text: "가" },
      { type: "delta", text: "나다" },
      { type: "delta", text: "라." },
    ]);
    expect(end).toEqual({
      type: "end",
      providerId: "cloudflare",
      model: "@cf/google/gemma-4-26b-a4b-it",
      finishReason: "stop",
      usage: { inputTokens: 4812, outputTokens: 150 },
    });
  });

  test("보내는 요청: 주소에 계정 id, 키는 헤더, 본문은 설정값 + stream", async () => {
    await run(providersFor(fake));
    const request = fake.requests[0]!;
    expect(request.path).toBe("/accounts/fake-account/ai/v1/chat/completions");
    expect(request.authorization).toBe("Bearer fake-token");
    expect(request.body).toEqual({
      model: "@cf/google/gemma-4-26b-a4b-it",
      messages: MESSAGES,
      temperature: 0.7,
      max_tokens: 1024,
      chat_template_kwargs: { enable_thinking: false },
      stream: true,
      stream_options: { include_usage: true },
    });
    expect(buildRequestBody(realFile.providers[0]!, MESSAGES, realFile.request, false)).not.toHaveProperty("stream");
  });

  test("바이트가 잘게 잘려 와도 글자가 깨지지 않는다", async () => {
    const chunks = ["마음이 ", "복잡할 때는 🌱 ", "잠깐 쉬어도 괜찮아요."];
    for (const sliceBytes of [1, 5, 17]) {
      fake.behave({ kind: "reply", chunks, sliceBytes });
      expect((await run(providersFor(fake))).text).toBe(chunks.join(""));
    }
  });

  test("생각 내용(reasoning_content)은 내보내지 않는다", async () => {
    fake.behave({ kind: "reply", chunks: ["답변만"], reasoning: "속으로 한 생각" });
    const { text } = await run(providersFor(fake));
    expect(text).toBe("답변만");
  });

  test("최대 길이에서 잘리면 finishReason 이 length", async () => {
    fake.behave({ kind: "reply", chunks: ["길게 말하다가"], finishReason: "length" });
    expect((await run(providersFor(fake))).end).toMatchObject({ finishReason: "length" });
  });

  test("[DONE] 이 없어도 끝 표시(finish_reason)가 있으면 끝난 것", async () => {
    fake.behave({ kind: "reply", chunks: ["끝"], omitDone: true });
    const { error, end } = await run(providersFor(fake));
    expect(error).toBeUndefined();
    expect(end).toMatchObject({ finishReason: "stop" });
  });
});

describe("스트리밍 실패", () => {
  test("오류 상태: 시작 전 실패, 상태 코드만 남긴다(오류 본문은 버린다)", async () => {
    fake.behave({ kind: "status", status: 429, body: "quota exceeded for 비밀-본문" });
    const { error, events } = await run(providersFor(fake));
    expect(events).toEqual([]);
    expect(error).toMatchObject({ started: false, aborted: false });
    expect(error?.attempts).toEqual([{ providerId: "cloudflare", failure: "http", status: 429 }]);
    expect(`${error?.message} ${JSON.stringify(error?.attempts)}`).not.toContain("비밀-본문");
  });

  test("첫 글자가 제한 시간 안에 오지 않으면 timeout", async () => {
    fake.behave({ kind: "hang" });
    const started = performance.now();
    const { error } = await run(providersFor(fake, { firstTokenTimeoutMs: 80, totalTimeoutMs: 1000 }));
    expect(error?.attempts).toEqual([{ providerId: "cloudflare", failure: "timeout" }]);
    expect(error?.started).toBe(false);
    expect(performance.now() - started).toBeLessThan(600);
  });

  test("받다가 멈추면 전체 제한 시간에서 끊는다", async () => {
    fake.behave({ kind: "stall", chunks: ["여기까지"] });
    const { error, text } = await run(providersFor(fake, { firstTokenTimeoutMs: 80, totalTimeoutMs: 200 }));
    expect(text).toBe("여기까지");
    expect(error).toMatchObject({ started: true });
    expect(error?.attempts).toEqual([{ providerId: "cloudflare", failure: "timeout" }]);
  });

  test("끝 표시 없이 닫히면 끊긴 것", async () => {
    fake.behave({ kind: "cut", chunks: ["말하다가 "] });
    const { error, text } = await run(providersFor(fake));
    expect(text).toBe("말하다가 ");
    expect(error).toMatchObject({ started: true, aborted: false });
    expect(error?.attempts).toEqual([{ providerId: "cloudflare", failure: "stream" }]);
  });

  test("글자 없이 끝나면 빈 답변", async () => {
    fake.behave({ kind: "empty" });
    const { error } = await run(providersFor(fake));
    expect(error?.attempts).toEqual([{ providerId: "cloudflare", failure: "empty" }]);
    expect(error?.started).toBe(false);
  });

  test("키나 계정 id 가 없으면 부르지 않고 건너뛴다", async () => {
    for (const env of [{ CLOUDFLARE_ACCOUNT_ID: "a" }, { CLOUDFLARE_API_TOKEN: "t" }, {}]) {
      const { error } = await run(providersFor(fake), { env: env as Record<string, string> });
      expect(error?.attempts).toEqual([{ providerId: "cloudflare", failure: "skipped" }]);
    }
    expect(fake.requests).toHaveLength(0);
  });

  test("연결할 수 없는 주소", async () => {
    const file = providersFor(fake);
    file.providers[0]!.baseURL = "http://127.0.0.1:9/ai/v1";
    const { error } = await run(file);
    expect(error?.attempts).toEqual([{ providerId: "cloudflare", failure: "network" }]);
  });
});

describe("폴백 (제공자를 둘 두었을 때)", () => {
  test("글자가 나가기 전에 실패하면 다음 제공자로 넘어간다", async () => {
    fake.behave({ kind: "status", status: 503 });
    const { text, end, error } = await run(twoProviders());
    expect(error).toBeUndefined();
    expect(text).toBe("두 번째 제공자");
    expect(end).toMatchObject({ providerId: "second" });
  });

  test("글자가 나간 뒤에 끊기면 넘어가지 않는다", async () => {
    fake.behave({ kind: "cut", chunks: ["반쯤 "] });
    const { text, error } = await run(twoProviders());
    expect(text).toBe("반쯤 ");
    expect(error?.started).toBe(true);
    expect(second.requests).toHaveLength(0);
  });

  test("둘 다 실패하면 시도한 기록이 순서대로 남는다", async () => {
    fake.behave({ kind: "status", status: 500 });
    second.behave({ kind: "empty" });
    const { error } = await run(twoProviders());
    expect(error?.attempts).toEqual([
      { providerId: "cloudflare", failure: "http", status: 500 },
      { providerId: "second", failure: "empty" },
    ]);
  });
});

describe("받는 쪽이 끊을 때", () => {
  test("끊으면 제공자 호출도 끊긴다", async () => {
    fake.behave({ kind: "stall", chunks: ["첫 조각"] });
    const before = fake.aborted;
    const controller = new AbortController();
    const file = providersFor(fake, { firstTokenTimeoutMs: 2000, totalTimeoutMs: 5000 });
    let error: unknown;
    try {
      for await (const event of streamWithFailover(MESSAGES, file, { env: FAKE_ENV, signal: controller.signal })) {
        if (event.type === "delta") controller.abort();
      }
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ aborted: true, started: true });
    await Bun.sleep(50);
    expect(fake.aborted).toBe(before + 1);
  });

  test("읽기를 그만두면(return) 제공자 호출도 끊긴다", async () => {
    fake.behave({ kind: "stall", chunks: ["첫 조각"] });
    const before = fake.aborted;
    const file = providersFor(fake, { firstTokenTimeoutMs: 2000, totalTimeoutMs: 5000 });
    for await (const event of streamWithFailover(MESSAGES, file, { env: FAKE_ENV })) {
      if (event.type === "delta") break;
    }
    await Bun.sleep(50);
    expect(fake.aborted).toBe(before + 1);
  });

  test("이미 끊긴 신호면 부르지 않는다", async () => {
    const { error } = await run(providersFor(fake), { signal: AbortSignal.abort() });
    expect(error).toMatchObject({ aborted: true, started: false });
    expect(fake.requests).toHaveLength(0);
  });
});

describe("스트리밍 상담 (streamAdvice)", () => {
  const CRISIS = "요즘 너무 힘들어서 죽고 싶다는 생각이 들어요";
  const PLAIN = "이직을 할지 말지 고민이에요";

  async function advise(userMessage: string, signal?: AbortSignal) {
    const prepared = await prepareAdvice({ personaId: "career", typeCode: "INFP", userMessage });
    const events: AdviceEvent[] = [];
    for await (const event of streamAdvice(prepared, { providers: providersFor(fake), env: FAKE_ENV, signal })) {
      events.push(event);
    }
    const text = events.map((e) => (e.type === "delta" ? e.text : "")).join("");
    const last = events.at(-1);
    if (!last || last.type === "delta") throw new Error("done 이나 error 로 끝나야 한다");
    return { prepared, events, text, last };
  }

  test("정상: delta … done, 위기가 아니면 자원은 비어 있다", async () => {
    const { text, last, prepared } = await advise(PLAIN);
    expect(text).toBe("안녕하세요.");
    expect(last).toMatchObject({
      type: "done",
      providerId: "cloudflare",
      finishReason: "stop",
      promptVersion: prepared.promptVersion,
      safety: { crisis: false, matched: [], resources: [] },
    });
    expect(prepared.crisisFallback).toBeUndefined();
  });

  test("제공자에게 가는 메시지는 [system, user] 이고 system 은 준비한 것 그대로", async () => {
    const { prepared } = await advise(PLAIN);
    expect(fake.requests[0]?.body.messages).toEqual(prepared.messages);
    expect(prepared.messages.map((m) => m.role)).toEqual(["system", "user"]);
  });

  test("위기 메시지: 답변과 함께 safety 가 실려 온다", async () => {
    const { last, prepared } = await advise(CRISIS);
    expect(last).toMatchObject({ type: "done", providerId: "cloudflare", safety: { crisis: true } });
    expect(last.safety.resources.map((r) => r.contact)).toContain("109");
    expect(prepared.messages[0]?.content).toContain("[이번 메시지 주의]");
  });

  test("위기 메시지 + 모든 제공자 실패 → 고정 안내와 상담 자원 (완료 기준 3)", async () => {
    for (const behavior of [
      { kind: "status", status: 500 } as const,
      { kind: "hang" } as const,
      { kind: "empty" } as const,
    ]) {
      fake.behave(behavior);
      const { events, text, last, prepared } = await advise(CRISIS);
      expect(events.map((e) => e.type)).toEqual(["delta", "done"]);
      expect(text).toBe(prepared.crisisFallback!);
      expect(text).toContain("109");
      expect(text).toContain("1577-0199");
      expect(last).toMatchObject({ type: "done", providerId: "fallback", model: "none", safety: { crisis: true } });
      expect(last.safety.resources.length).toBeGreaterThanOrEqual(4);
    }
  });

  test("위기 메시지 + 키가 없음 → 그래도 고정 안내", async () => {
    const prepared = await prepareAdvice({ personaId: "growth", typeCode: "ENTJ", userMessage: CRISIS });
    const events: AdviceEvent[] = [];
    for await (const event of streamAdvice(prepared, { providers: providersFor(fake), env: {} })) events.push(event);
    expect(events.at(-1)).toMatchObject({ type: "done", providerId: "fallback" });
    expect(fake.requests).toHaveLength(0);
  });

  test("위기가 아닌데 실패 → error (고정 안내 없음)", async () => {
    fake.behave({ kind: "status", status: 503 });
    const { events } = await advise(PLAIN);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: "error",
      reason: "provider_unavailable",
      started: false,
      attempts: [{ providerId: "cloudflare", failure: "http", status: 503 }],
      safety: { crisis: false },
    });
  });

  test("위기 메시지를 받다가 끊김 → error 이고 safety 는 그대로 온다", async () => {
    fake.behave({ kind: "cut", chunks: ["많이 힘드셨겠어요. "] });
    const { events, last } = await advise(CRISIS);
    expect(events.map((e) => e.type)).toEqual(["delta", "error"]);
    expect(last).toMatchObject({ type: "error", reason: "provider_unavailable", started: true, safety: { crisis: true } });
    expect(last.safety.resources.length).toBeGreaterThanOrEqual(4);
  });

  test("받는 쪽이 끊으면 error(aborted) 로 끝난다", async () => {
    fake.behave({ kind: "hang" });
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 30);
    const { last } = await advise(CRISIS, controller.signal);
    expect(last).toMatchObject({ type: "error", reason: "aborted" });
  });

  test("없는 상담사 · 유형은 제공자를 부르기 전에 막힌다", async () => {
    expect(prepareAdvice({ personaId: "nobody", typeCode: "INFP", userMessage: PLAIN })).rejects.toThrow("페르소나");
    expect(prepareAdvice({ personaId: "career", typeCode: "ABCD", userMessage: PLAIN })).rejects.toThrow("유형");
    expect(fake.requests).toHaveLength(0);
  });
});
