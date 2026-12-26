// SSE 읽기: 조각이 어디서 잘려 와도 같은 결과여야 한다 (stage2_plan.md 2-4 기준, 서버 · 브라우저 공용)
import { describe, expect, test } from "bun:test";
import { parseSSE, type SSEMessage } from "../src/sse";

async function* chunked(text: string, size: number): AsyncGenerator<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  for (let i = 0; i < bytes.length; i += size) yield bytes.slice(i, i + size);
}

async function collect(text: string, size = 4096): Promise<SSEMessage[]> {
  const out: SSEMessage[] = [];
  for await (const message of parseSSE(chunked(text, size))) out.push(message);
  return out;
}

const SAMPLE =
  'event: delta\ndata: {"text":"안녕하세요, "}\n\n' +
  ': 주석 줄\n' +
  'event: delta\ndata: {"text":"반가워요 🌱"}\n\n' +
  'data: 이름 없는 이벤트\n\n' +
  'event: done\ndata: {"a":1,\ndata: "b":2}\n\n';

const EXPECTED: SSEMessage[] = [
  { event: "delta", data: '{"text":"안녕하세요, "}' },
  { event: "delta", data: '{"text":"반가워요 🌱"}' },
  { event: "message", data: "이름 없는 이벤트" },
  { event: "done", data: '{"a":1,\n"b":2}' },
];

describe("parseSSE", () => {
  test("이벤트 이름 · 여러 줄 data · 주석", async () => {
    expect(await collect(SAMPLE)).toEqual(EXPECTED);
  });

  test("어느 바이트에서 잘려 와도 같다 (한글 · 이모지의 중간 포함)", async () => {
    const bytes = new TextEncoder().encode(SAMPLE).length;
    for (let size = 1; size <= bytes; size++) {
      expect(await collect(SAMPLE, size)).toEqual(EXPECTED);
    }
  });

  test("줄 끝이 \\r\\n 이거나 \\r 이어도 같다", async () => {
    for (const eol of ["\r\n", "\r"]) {
      const text = SAMPLE.replaceAll("\n", eol);
      for (const size of [1, 2, 3, 7, 4096]) {
        expect(await collect(text, size)).toEqual(
          EXPECTED.map((m) => ({ ...m, data: m.data })),
        );
      }
    }
  });

  test("빈 줄 없이 끝난 마지막 메시지는 버린다 (끊긴 것)", async () => {
    expect(await collect('event: delta\ndata: {"text":"끝까지 온 것"}\n\nevent: delta\ndata: {"text":"끊긴')).toEqual([
      { event: "delta", data: '{"text":"끝까지 온 것"}' },
    ]);
  });

  test("data 뒤 공백 하나만 뗀다 · 모르는 칸은 버린다", async () => {
    expect(await collect("id: 7\nretry: 100\ndata:  두 칸\ndata:붙여 씀\n\n")).toEqual([
      { event: "message", data: " 두 칸\n붙여 씀" },
    ]);
  });

  test("ReadableStream 도 받는다", async () => {
    const stream = new Response(SAMPLE).body!;
    const out: SSEMessage[] = [];
    for await (const message of parseSSE(stream)) out.push(message);
    expect(out).toEqual(EXPECTED);
  });

  test("다 읽기 전에 그만두면 흐름을 닫는다 (ReadableStream)", async () => {
    let cancelled = false;
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1;
        controller.enqueue(new TextEncoder().encode(`data: ${sent}\n\n`));
      },
      cancel() {
        cancelled = true;
      },
    });
    for await (const message of parseSSE(stream)) {
      if (message.data === "2") break;
    }
    expect(cancelled).toBe(true);
    expect(stream.locked).toBe(false);
  });

  test("흐름이 중간에 오류로 끝나면 그 오류가 그대로 나온다", async () => {
    let step = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        step += 1;
        if (step === 1) controller.enqueue(new TextEncoder().encode("data: 1\n\n"));
        else controller.error(new Error("끊김"));
      },
    });
    const seen: string[] = [];
    let thrown: unknown;
    try {
      for await (const message of parseSSE(stream)) seen.push(message.data);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).toBe("끊김");
    expect(seen).toEqual(["1"]);
    expect(stream.locked).toBe(false);
  });
});
