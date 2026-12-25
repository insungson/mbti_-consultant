// 모든 오류 응답은 { error: { code, message } } 한 가지 모양이다 (architecture.md §6.2 규칙 5)
import { describe, expect, test } from "bun:test";
import { ERRORS, ErrorSchema, codeForStatus } from "../src/errors";
import { makeApp, postJson } from "./helpers";

const MARKER = "새어나가면안되는글자-7f3a";

async function expectError(res: Response, status: number, code: keyof typeof ERRORS) {
  expect(res.status).toBe(status);
  expect(res.headers.get("content-type")).toContain("application/json");
  expect(res.headers.get("x-request-id")).toBeTruthy();
  const text = await res.text();
  expect(text).not.toContain(MARKER);
  const body = JSON.parse(text);
  // 모양이 정확히 같다: 다른 칸이 없다
  expect(Object.keys(body)).toEqual(["error"]);
  expect(Object.keys(body.error)).toEqual(["code", "message"]);
  expect(ErrorSchema.parse(body).error.code).toBe(code);
  return body.error as { code: string; message: string };
}

describe("오류 응답의 모양", () => {
  const { request, raw } = makeApp();

  test("없는 주소 (v1 안)", async () => {
    await expectError(await request(`/nothing/${MARKER}`), 404, "not_found");
  });

  test("없는 주소 (v1 밖)", async () => {
    await expectError(await raw(`http://api.test/${MARKER}`), 404, "not_found");
    await expectError(await raw("http://api.test/v1/health"), 404, "not_found");
  });

  test("쓸 수 없는 메서드는 405 와 Allow", async () => {
    const res = await request("/health", { method: "PUT" });
    expect(res.headers.get("allow")).toContain("GET");
    await expectError(res, 405, "method_not_allowed");
  });

  test("입력 검증 실패: 무엇이 틀렸는지에 입력을 싣지 않는다", async () => {
    const tooLong = JSON.stringify({ message: MARKER.repeat(3) });
    await expectError(await request("/_test/echo", postJson(tooLong)), 400, "invalid_request");
    await expectError(await request("/_test/echo", postJson(JSON.stringify({ message: 1 }))), 400, "invalid_request");
  });

  test("깨진 JSON", async () => {
    await expectError(await request("/_test/echo", postJson(`{"message": "${MARKER}`)), 400, "invalid_request");
  });

  test("본문 없이 보냄", async () => {
    await expectError(await request("/_test/echo", { method: "POST" }), 400, "invalid_request");
  });

  test("정해진 코드로 던진 오류", async () => {
    const error = await expectError(await request("/_test/api-error"), 400, "invalid_request");
    expect(error.message).toBe(ERRORS.invalid_request.message);
  });

  test("예상하지 못한 예외는 internal 이고 설명을 내보내지 않는다", async () => {
    const error = await expectError(await request("/_test/throw", postJson(MARKER)), 500, "internal");
    expect(error.message).toBe(ERRORS.internal.message);
  });

  test("Error 가 아닌 것을 던져도 같은 모양", async () => {
    const error = await expectError(await request("/_test/throw-string"), 500, "internal");
    expect(error.message).not.toContain("문자열을 던짐");
  });

  test("정상 경로는 이어서 잘 답한다 (오류 뒤에도)", async () => {
    const res = await request("/_test/echo", postJson(JSON.stringify({ message: "안녕" })));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ length: 2 });
  });
});

describe("상태 → 코드", () => {
  test.each([
    [400, "invalid_request"],
    [413, "invalid_request"],
    [404, "not_found"],
    [405, "method_not_allowed"],
    [500, "internal"],
    [503, "internal"],
  ] as const)("%d → %s", (status, code) => {
    expect(codeForStatus(status)).toBe(code);
  });

  test("코드마다 정해 둔 상태가 4xx · 5xx 다", () => {
    for (const { status } of Object.values(ERRORS)) expect(status).toBeGreaterThanOrEqual(400);
  });
});
