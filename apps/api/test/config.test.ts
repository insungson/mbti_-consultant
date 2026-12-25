// 설정: 없는 것은 이름만 말하고 멈춘다. 값은 찍지 않는다
import { describe, expect, test } from "bun:test";
import { ConfigError, DEFAULT_HOST, DEFAULT_PORT, loadConfig as load } from "../src/config";

const SECRET = "secret-value-never-printed-91be";
const REQUIRED_ENV = ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN"];
const full = { CLOUDFLARE_ACCOUNT_ID: SECRET, CLOUDFLARE_API_TOKEN: SECRET };
const loadConfig = (env: Record<string, string | undefined>) => load(env, REQUIRED_ENV);

function problemsOf(env: Record<string, string | undefined>): ConfigError {
  try {
    loadConfig(env);
  } catch (error) {
    if (error instanceof ConfigError) return error;
    throw error;
  }
  throw new Error("오류가 나야 한다");
}

describe("설정 읽기", () => {
  test("다 있으면 기본 주소(이 컴퓨터 안) · 기본 포트", () => {
    expect(loadConfig(full)).toEqual({ host: DEFAULT_HOST, port: DEFAULT_PORT });
    expect(DEFAULT_HOST).toBe("127.0.0.1");
  });

  test("포트 · 주소를 바꿀 수 있다", () => {
    expect(loadConfig({ ...full, API_PORT: "9000", API_HOST: "0.0.0.0" })).toEqual({ host: "0.0.0.0", port: 9000 });
  });

  test("없는 것을 모두 이름으로 알려 준다", () => {
    const error = problemsOf({});
    expect(error.problems).toHaveLength(REQUIRED_ENV.length);
    for (const name of REQUIRED_ENV) expect(error.message).toContain(name);
  });

  test("빈 값도 없는 것으로 본다", () => {
    expect(problemsOf({ ...full, CLOUDFLARE_API_TOKEN: "  " }).problems).toEqual([
      "CLOUDFLARE_API_TOKEN: 환경변수가 없습니다",
    ]);
  });

  test("값은 오류 설명에 나오지 않는다", () => {
    const error = problemsOf({ CLOUDFLARE_ACCOUNT_ID: SECRET, API_PORT: `${SECRET}` });
    expect(error.message).not.toContain(SECRET);
    expect(error.problems).toHaveLength(2);
  });

  test.each(["0", "65536", "80.5", "abc"])("포트 %s 는 거절", (port) => {
    expect(problemsOf({ ...full, API_PORT: port }).problems[0]).toStartWith("API_PORT");
  });
});
