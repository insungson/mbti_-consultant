// 가짜 제공자: OpenAI 호환 /chat/completions 처럼 답하는 로컬 서버.
// 테스트가 Cloudflare 를 부르지 않게 한다 (docs/plan/stage2_plan.md 2-2).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ProvidersFile } from "../src/chatbot/types";

export type FakeBehavior =
  /** 정상 답변. chunks 를 delta 로 나눠 보낸다 */
  | {
      kind: "reply";
      chunks: string[];
      finishReason?: string;
      usage?: { prompt_tokens: number; completion_tokens: number };
      /** SSE 바이트를 이 크기로 잘라 보낸다(한글 한 글자의 중간에서도 잘린다) */
      sliceBytes?: number;
      /** 답변 앞에 생각 내용(reasoning_content)을 끼워 보낸다 */
      reasoning?: string;
      /** [DONE] 을 보내지 않는다(finish_reason 은 보낸다) */
      omitDone?: boolean;
    }
  /** 오류 상태 */
  | { kind: "status"; status: number; body?: string }
  /** chunks 만 보내고 끝 표시 없이 닫는다 */
  | { kind: "cut"; chunks: string[] }
  /** 글자 없이 끝낸다 */
  | { kind: "empty" }
  /** 답하지 않고 붙잡아 둔다 */
  | { kind: "hang" }
  /** 첫 조각을 보낸 뒤 붙잡아 둔다 */
  | { kind: "stall"; chunks: string[] };

export interface FakeRequest {
  path: string;
  authorization: string | null;
  body: Record<string, unknown>;
}

export interface FakeProvider {
  url: string;
  requests: FakeRequest[];
  /** 받는 쪽이 끊은 요청 수 */
  aborted: number;
  /** 다음 요청부터의 동작. 배열이면 요청마다 하나씩 쓴다(마지막 것은 계속 쓴다) */
  behave(next: FakeBehavior | FakeBehavior[]): void;
  stop(): Promise<void>;
}

const encoder = new TextEncoder();

function sseChunk(payload: unknown): string {
  return `data: ${typeof payload === "string" ? payload : JSON.stringify(payload)}\n\n`;
}

function deltaChunk(delta: Record<string, unknown>, finishReason: string | null = null) {
  return { id: "fake", object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason: finishReason }] };
}

export function startFakeProvider(): FakeProvider {
  let queue: FakeBehavior[] = [{ kind: "reply", chunks: ["안녕", "하세요."] }];
  const state = { requests: [] as FakeRequest[], aborted: 0 };

  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    idleTimeout: 30,
    async fetch(req) {
      const body = (await req.json()) as Record<string, unknown>;
      state.requests.push({
        path: new URL(req.url).pathname,
        authorization: req.headers.get("authorization"),
        body,
      });
      req.signal.addEventListener("abort", () => state.aborted++, { once: true });
      const behavior = queue.length > 1 ? queue.shift()! : queue[0]!;

      if (behavior.kind === "status") {
        return new Response(behavior.body ?? `{"errors":[{"message":"fake ${behavior.status}"}]}`, {
          status: behavior.status,
        });
      }
      if (behavior.kind === "hang") return new Promise<Response>(() => {});

      if (body.stream !== true) {
        if (behavior.kind !== "reply") return new Response("{}", { status: 500 });
        return Response.json({
          choices: [{ message: { role: "assistant", content: behavior.chunks.join("") }, finish_reason: behavior.finishReason ?? "stop" }],
          usage: behavior.usage ?? { prompt_tokens: 10, completion_tokens: 5 },
        });
      }

      const parts: string[] = [];
      if (behavior.kind === "reply" && behavior.reasoning) {
        parts.push(sseChunk(deltaChunk({ role: "assistant", reasoning_content: behavior.reasoning })));
      }
      if (behavior.kind !== "empty") {
        for (const text of behavior.chunks) parts.push(sseChunk(deltaChunk({ content: text })));
      }
      if (behavior.kind === "reply" || behavior.kind === "empty") {
        const finishReason = behavior.kind === "reply" ? (behavior.finishReason ?? "stop") : "stop";
        parts.push(sseChunk(deltaChunk({}, finishReason)));
        const usage = behavior.kind === "reply" ? (behavior.usage ?? { prompt_tokens: 10, completion_tokens: 5 }) : undefined;
        if (usage) parts.push(sseChunk({ id: "fake", choices: [], usage }));
        if (!(behavior.kind === "reply" && behavior.omitDone)) parts.push(sseChunk("[DONE]"));
      }

      const bytes = encoder.encode(parts.join(""));
      const size = behavior.kind === "reply" && behavior.sliceBytes ? behavior.sliceBytes : bytes.length;
      const stall = behavior.kind === "stall";
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          for (let offset = 0; offset < bytes.length; offset += size) {
            controller.enqueue(bytes.slice(offset, offset + size));
            await Bun.sleep(0);
          }
          if (!stall) controller.close();
        },
      });
      return new Response(stream, { headers: { "Content-Type": "text/event-stream" } });
    },
  });

  return {
    url: `http://127.0.0.1:${server.port}`,
    get requests() {
      return state.requests;
    },
    get aborted() {
      return state.aborted;
    },
    behave(next) {
      queue = Array.isArray(next) ? [...next] : [next];
    },
    stop: () => server.stop(true),
  };
}

export const FAKE_ENV = { CLOUDFLARE_ACCOUNT_ID: "fake-account", CLOUDFLARE_API_TOKEN: "fake-token" };

/** 실제 설정(data/ai-providers.json)에서 주소만 가짜 서버로 바꾼 것. 제한 시간은 테스트용으로 줄인다 */
export function providersFor(fake: FakeProvider, stream = { firstTokenTimeoutMs: 300, totalTimeoutMs: 1500 }): ProvidersFile {
  const file = JSON.parse(
    readFileSync(join(import.meta.dir, "..", "..", "..", "data", "ai-providers.json"), "utf-8"),
  ) as ProvidersFile;
  return {
    ...file,
    request: { ...file.request, stream },
    providers: file.providers.map((p) => ({
      ...p,
      baseURL: p.baseURL.replace("https://api.cloudflare.com/client/v4", fake.url),
    })),
  };
}
