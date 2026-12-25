// 신원: X-Device-Id (익명 UUID) — architecture.md §6.2 규칙 3
import { describe, expect, test } from "bun:test";
import { isDeviceId } from "../src/middleware/identity";
import { makeApp } from "./helpers";

const VALID = "3F2B8C1E-9D4A-4B7C-8E21-0A1B2C3D4E5F";

describe("X-Device-Id", () => {
  const { request } = makeApp();

  test("UUID 면 지나가고 소문자로 맞춘다", async () => {
    const res = await request("/_test/device", { headers: { "X-Device-Id": VALID } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deviceId: VALID.toLowerCase() });
  });

  test.each([
    ["없음", undefined],
    ["빈 값", ""],
    ["UUID 아님", "device-1"],
    ["길이만 맞음", "zzzzzzzz-zzzz-4zzz-8zzz-zzzzzzzzzzzz"],
    ["앞뒤에 글자가 붙음", `x${VALID}`],
    ["두 개를 이어 붙임", `${VALID},${VALID}`],
  ])("%s → 400", async (_name, value) => {
    const res = await request("/_test/device", { headers: value === undefined ? {} : { "X-Device-Id": value } });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "invalid_request" } });
  });

  test("신원이 필요 없는 경로는 헤더 없이 된다", async () => {
    expect((await request("/health")).status).toBe(200);
  });

  test("형식 확인 함수", () => {
    expect(isDeviceId(crypto.randomUUID())).toBe(true);
    expect(isDeviceId("00000000-0000-0000-0000-000000000000")).toBe(false);
    expect(isDeviceId(undefined)).toBe(false);
  });
});
