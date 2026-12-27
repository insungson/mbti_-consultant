// 상담 사용량 보기(stage3_plan.md 3-7): 요청 로그의 정해진 칸만으로 날짜별 숫자를 낸다.
import { describe, expect, test } from "bun:test";
import { formatRequestLog, type RequestLog } from "../src/log";
import { summarizeLog } from "../scripts/log_report";
import { DEVICE, authHeaders, makeApp, postJson } from "./helpers";

const line = (entry: Partial<RequestLog>) =>
  formatRequestLog({ time: "2026-12-26T03:00:00.000Z", requestId: "r", method: "POST", route: "/api/v1/chat", status: 200, durationMs: 1, ...entry });
const answered = (extra: Partial<RequestLog> = {}) =>
  line({ personaId: "career", providerId: "cloudflare", promptVersion: "2.7.0", finishReason: "stop", inputTokens: 1000, outputTokens: 200, ...extra });

describe("요청 로그에서 사용량 세기", () => {
  test("답한 것 · 잘린 것 · 토큰을 한국 시간 날짜로 모은다", () => {
    const { days, answeredByUtcDay } = summarizeLog([
      answered(),
      answered({ finishReason: "length" }),
      // 한국 시간으로는 다음 날(27일 00:30), UTC 로는 아직 26일
      answered({ time: "2026-12-26T15:30:00.000Z", inputTokens: 50, outputTokens: 5 }),
    ]);
    expect(days["2026-12-26"]).toMatchObject({ chat: 2, answered: 2, cutShort: 1, inputTokens: 2000, outputTokens: 400 });
    expect(days["2026-12-27"]).toMatchObject({ chat: 1, answered: 1, inputTokens: 50, outputTokens: 5 });
    expect(answeredByUtcDay).toEqual({ "2026-12-26": 3 });
  });

  test("한도 · 제공자 실패 · 그 밖의 오류를 나눠 센다. 답하지 못한 것은 답한 수에 넣지 않는다", () => {
    const { days, answeredByUtcDay } = summarizeLog([
      line({ status: 429, errorCode: "rate_limited", limitScope: "device" }),
      line({ status: 429, errorCode: "rate_limited", limitScope: "global" }),
      line({ status: 429, errorCode: "rate_limited", limitScope: "global" }),
      line({ status: 503, errorCode: "provider_unavailable", providerFailure: "timeout" }),
      // 답변 도중 끊김: 상태는 200 이지만 실패다
      line({ providerId: "cloudflare", providerFailure: "stream", errorCode: "provider_unavailable" }),
      line({ status: 400, errorCode: "message_too_long" }),
      line({ status: 401, errorCode: "session_required" }),
      // 한도에 걸렸지만 위기 메시지라 고정 안내로 답함
      line({ providerId: "fallback", limitScope: "device" }),
    ]);
    expect(days["2026-12-26"]).toMatchObject({
      chat: 8,
      answered: 0,
      fallback: 1,
      limited: { device: 2, global: 2 },
      providerFailed: { timeout: 1, stream: 1 },
      otherErrors: { message_too_long: 1, session_required: 1 },
    });
    expect(answeredByUtcDay).toEqual({});
  });

  test("서버가 실제로 쓴 줄을 읽는다: 봇 확인 통과 · 실패, 다른 경로와 JSON 이 아닌 줄은 건너뛴다", async () => {
    let pass: "ok" | "rejected" | "wrong_hostname" = "ok";
    const app = makeApp({ turnstile: () => pass });
    const session = () => app.request("/session", postJson(JSON.stringify({ turnstileToken: "t" }), { "X-Device-Id": DEVICE }));
    expect((await session()).status).toBe(200);
    pass = "rejected";
    expect((await session()).status).toBe(403);
    // 다른 사이트에서 받은 토큰: 응답은 거절과 같고, 로그에만 까닭이 남는다
    pass = "wrong_hostname";
    const wrongHost = await session();
    expect(wrongHost.status).toBe(403);
    expect(((await wrongHost.json()) as { error: { code: string } }).error.code).toBe("verification_failed");
    expect(app.lines.at(-1)).toContain('"verifyFailure":"hostname"');
    await app.request("/health");
    await app.request("/events", postJson(JSON.stringify({ event: "test_start" })));
    // 입력이 틀린 상담 요청
    expect((await app.request("/chat", postJson("{}", authHeaders()))).status).toBe(400);

    const { days } = summarizeLog(["시작: 릴리스 20261226-120000-abc1234", "", "{깨진 줄", ...app.lines]);
    expect(Object.keys(days)).toEqual(["2026-12-26"]);
    expect(days["2026-12-26"]).toMatchObject({ sessionOk: 1, sessionFailed: 2, sessionWrongHost: 1, chat: 1, answered: 0 });
    expect(Object.values(days["2026-12-26"]!.otherErrors).reduce((a, b) => a + b, 0)).toBe(1);
  });
});
