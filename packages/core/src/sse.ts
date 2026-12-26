// SSE(text/event-stream) 읽기. 순수 함수라 서버(제공자 답변 읽기)와 브라우저(API 답변 읽기)가 같이 쓴다.
// 조각이 어디서 잘려 와도(줄 중간 · 한글 한 글자의 중간) 맞게 이어 붙인다.

export interface SSEMessage {
  /** event: 줄이 없으면 "message" */
  event: string;
  data: string;
}

/**
 * 조각을 하나씩 꺼낸다. ReadableStream 은 reader 로 읽는다:
 * `for await (… of stream)` 은 아직 못 쓰는 브라우저가 있다(Safari).
 * 다 읽기 전에 그만두면(받는 쪽이 return · throw) 흐름을 닫는다.
 */
async function* chunksOf(body: ReadableStream<Uint8Array> | AsyncIterable<Uint8Array>): AsyncGenerator<Uint8Array> {
  if (!("getReader" in body)) {
    yield* body;
    return;
  }
  const reader = body.getReader();
  let finished = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        finished = true;
        return;
      }
      if (value) yield value;
    }
  } finally {
    if (!finished) reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

/**
 * 바이트 흐름을 SSE 메시지로 나눈다.
 * - 줄 끝은 \n · \r\n · \r 모두 받는다
 * - data: 줄이 여러 개면 줄바꿈으로 잇는다
 * - : 으로 시작하는 줄(주석)과 모르는 칸은 버린다
 * - 빈 줄 없이 끝난 마지막 메시지는 버린다(끊긴 것이다)
 */
export async function* parseSSE(
  body: ReadableStream<Uint8Array> | AsyncIterable<Uint8Array>
): AsyncGenerator<SSEMessage> {
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let event = "";
  let data: string[] = [];

  const takeLine = (line: string): SSEMessage | null => {
    if (line === "") {
      if (data.length === 0) {
        event = "";
        return null;
      }
      const message = { event: event || "message", data: data.join("\n") };
      event = "";
      data = [];
      return message;
    }
    if (line.startsWith(":")) return null;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") event = value;
    else if (field === "data") data.push(value);
    return null;
  };

  /** 버퍼에서 끝난 줄을 꺼낸다. atEnd 가 아니면 맨 끝의 \r 은 다음 조각(\n 일 수 있다)을 기다린다 */
  function* drain(atEnd: boolean): Generator<SSEMessage> {
    while (true) {
      const match = /\r\n|\n|\r/.exec(buffer);
      if (!match) return;
      if (!atEnd && match[0] === "\r" && match.index === buffer.length - 1) return;
      const line = buffer.slice(0, match.index);
      buffer = buffer.slice(match.index + match[0].length);
      const message = takeLine(line);
      if (message) yield message;
    }
  }

  for await (const chunk of chunksOf(body)) {
    buffer += decoder.decode(chunk, { stream: true });
    yield* drain(false);
  }
  buffer += decoder.decode();
  yield* drain(true);
}
