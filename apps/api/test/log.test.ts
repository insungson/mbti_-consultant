// 완료 기준 7(로그 부분): 로그에 상담 내용이 없다 (architecture.md §3 원칙 4, stage2_plan.md P9)
import { describe, expect, test } from "bun:test";
import { describeError, formatRequestLog } from "../src/log";
import { FIXED_NOW, makeApp, postJson } from "./helpers";

const MARKER = "표시문자열-로그에없어야함-c41d";
const ASCII_MARKER = "marker-must-not-be-logged-c41d";
const ALLOWED_KEYS = new Set([
  "time",
  "requestId",
  "method",
  "route",
  "status",
  "durationMs",
  "errorCode",
  "errorName",
  "errorAt",
  "personaId",
  "providerId",
  "promptVersion",
  "inputTokens",
  "outputTokens",
]);

describe("요청 로그", () => {
  test("본문 · 주소 · 쿼리 · 헤더에 넣은 표시 문자열이 로그에 없다", async () => {
    const { lines, request } = makeApp();
    const both = `${MARKER} ${ASCII_MARKER}`;
    const headers = {
      "X-Request-Id": ASCII_MARKER,
      "X-Device-Id": ASCII_MARKER,
      "X-Session-Token": ASCII_MARKER,
      "User-Agent": ASCII_MARKER,
      Referer: `https://example.test/${ASCII_MARKER}`,
    };

    const responses = await Promise.all([
      request("/_test/echo", postJson(JSON.stringify({ message: "짧게" }), headers)),
      request(`/_test/echo?q=${encodeURIComponent(both)}`, postJson(JSON.stringify({ message: both }), headers)),
      request("/_test/echo", postJson(`{"message": "${both}`, headers)),
      request("/_test/throw", postJson(both, headers)),
      request(`/${encodeURIComponent(MARKER)}/${ASCII_MARKER}?${ASCII_MARKER}=1`, { headers }),
      request("/_test/device", { headers }),
      request(`/health?note=${ASCII_MARKER}`, { method: "PUT", headers }),
      request(`/health?note=${ASCII_MARKER}`, { headers }),
    ]);

    expect(responses.map((r) => r.status)).toEqual([200, 400, 400, 500, 404, 400, 405, 200]);
    expect(lines).toHaveLength(responses.length);
    const all = lines.join("\n");
    expect(all).not.toContain(MARKER);
    expect(all).not.toContain(encodeURIComponent(MARKER));
    expect(all).not.toContain(ASCII_MARKER);
    expect(all).not.toContain("처리 실패");
  });

  test("한 줄은 정해진 칸만 가진 JSON 이다", async () => {
    const { lines, request } = makeApp();
    await request("/health");
    await request(`/nothing/${ASCII_MARKER}`);
    await request("/_test/throw", postJson(MARKER));

    const entries = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    for (const entry of entries) {
      for (const key of Object.keys(entry)) expect(ALLOWED_KEYS.has(key)).toBe(true);
      expect(entry.time).toBe(FIXED_NOW.toISOString());
      expect(typeof entry.durationMs).toBe("number");
    }
    expect(entries[0]).toMatchObject({ method: "GET", route: "/api/v1/health", status: 200 });
    expect(entries[0]?.errorCode).toBeUndefined();
    expect(entries[1]).toMatchObject({ route: "(unmatched)", status: 404, errorCode: "not_found" });
    expect(entries[2]).toMatchObject({
      route: "/api/v1/_test/throw",
      status: 500,
      errorCode: "internal",
      errorName: "TypeError",
    });
    expect(entries[2]?.errorAt).toMatch(/^helpers\.ts:\d+$/);
  });

  test("로그의 요청 id 는 응답 헤더와 같고 요청마다 다르다", async () => {
    const { lines, request } = makeApp();
    const first = await request("/health");
    const second = await request("/health");
    const ids = lines.map((line) => (JSON.parse(line) as { requestId: string }).requestId);
    expect(ids).toEqual([first.headers.get("x-request-id")!, second.headers.get("x-request-id")!]);
    expect(ids[0]).not.toBe(ids[1]);
  });

  test("처리하는 쪽이 채운 칸(상담사 · 제공자 · 토큰 · 프롬프트 버전)이 들어간다", async () => {
    const { lines, request } = makeApp();
    await request("/_test/fields");
    expect(JSON.parse(lines[0]!)).toMatchObject({
      personaId: "relationship",
      providerId: "cloudflare",
      promptVersion: "2.7.0",
      inputTokens: 1200,
      outputTokens: 340,
    });
  });
});

describe("로그 한 줄 만들기", () => {
  const base = {
    time: FIXED_NOW.toISOString(),
    requestId: "3f2b8c1e-9d4a-4b7c-8e21-0a1b2c3d4e5f",
    method: "POST",
    route: "/api/v1/chat",
    status: 200,
    durationMs: 12,
  };

  test("문장이 식별자 칸에 들어오면 버린다", () => {
    const line = formatRequestLog({ ...base, personaId: "친구랑 다퉜어요", providerId: "has space" });
    expect(JSON.parse(line)).toMatchObject({ personaId: "(invalid)", providerId: "(invalid)" });
    expect(line).not.toContain("친구");
  });

  test("정해지지 않은 칸은 옮기지 않는다", () => {
    const line = formatRequestLog({ ...base, message: MARKER, deviceId: ASCII_MARKER } as never);
    expect(line).not.toContain(MARKER);
    expect(line).not.toContain(ASCII_MARKER);
    expect(Object.keys(JSON.parse(line))).toEqual(["time", "requestId", "method", "route", "status", "durationMs"]);
  });

  test("너무 긴 글자와 숫자가 아닌 값", () => {
    const line = formatRequestLog({ ...base, errorCode: "a".repeat(81), inputTokens: Number.NaN });
    expect(JSON.parse(line)).toMatchObject({ errorCode: "(invalid)", inputTokens: -1 });
  });

  test("예외에서는 종류와 자리만 꺼낸다", () => {
    const described = describeError(new RangeError(MARKER));
    expect(described.errorName).toBe("RangeError");
    expect(described.errorAt).toMatch(/^log\.test\.ts:\d+$/);
    expect(JSON.stringify(described)).not.toContain(MARKER);
    expect(describeError("문자열")).toEqual({ errorName: "NonError" });
  });
});
