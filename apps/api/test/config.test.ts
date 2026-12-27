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
    expect(loadConfig(full)).toMatchObject({ host: DEFAULT_HOST, port: DEFAULT_PORT, production: false });
    expect(DEFAULT_HOST).toBe("127.0.0.1");
  });

  test("포트 · 주소를 바꿀 수 있다", () => {
    expect(loadConfig({ ...full, API_PORT: "9000", API_HOST: "0.0.0.0" })).toMatchObject({ host: "0.0.0.0", port: 9000 });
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

  test.each(["0", "65536", "80.5", "abc"])("포트 %s 는 거절 (값은 되풀이하지 않는다)", (port) => {
    expect(problemsOf({ ...full, API_PORT: port }).message).not.toContain(`: ${port}`);
  });
});

describe("비밀값 (세션 서명 · Turnstile)", () => {
  const production = { ...full, NODE_ENV: "production" };
  const realSecrets = { SESSION_SECRET: "s".repeat(40), TURNSTILE_SECRET_KEY: "0x4AAAAAAA-real-looking-key" };
  const realSite = { ...realSecrets, TURNSTILE_HOSTNAMES: "example.test" };

  test("개발: 없으면 이번 실행에만 쓰는 값을 만들고 알린다 (값은 알림에 없다)", () => {
    const a = loadConfig(full);
    const b = loadConfig(full);
    expect(a.sessionSecret.length).toBeGreaterThanOrEqual(32);
    expect(a.sessionSecret).not.toBe(b.sessionSecret);
    expect(a.notices).toHaveLength(2);
    expect(a.notices.join(" ")).not.toContain(a.sessionSecret);
    expect(a.notices.join(" ")).toContain("SESSION_SECRET");
    expect(a.notices.join(" ")).toContain("TURNSTILE_SECRET_KEY");
  });

  test("개발: 준 값이 있으면 그대로 쓰고 알림이 없다", () => {
    const config = loadConfig({ ...full, ...realSecrets });
    expect(config.sessionSecret).toBe(realSecrets.SESSION_SECRET);
    expect(config.turnstileSecret).toBe(realSecrets.TURNSTILE_SECRET_KEY);
    expect(config.notices).toEqual([]);
  });

  test("운영: 서명 키 · 봇 확인 키 · 봇 확인 주소가 꼭 있어야 한다", () => {
    const error = problemsOf(production);
    expect(error.problems.map((p) => p.split(":")[0])).toEqual(["SESSION_SECRET", "TURNSTILE_SECRET_KEY", "TURNSTILE_HOSTNAMES"]);
    expect(problemsOf({ ...production, ...realSecrets }).problems.map((p) => p.split(":")[0])).toEqual(["TURNSTILE_HOSTNAMES"]);
    expect(loadConfig({ ...production, ...realSite })).toMatchObject({ production: true, notices: [], turnstileHostnames: ["example.test"] });
  });

  test("봇 확인 주소: 쉼표로 나눈 이름을 소문자로 읽는다. 이름이 아닌 것은 거절하고 값을 되풀이하지 않는다", () => {
    const config = loadConfig({ ...production, ...realSite, TURNSTILE_HOSTNAMES: " Example.test , www.example.test,, " });
    expect(config.turnstileHostnames).toEqual(["example.test", "www.example.test"]);
    for (const bad of ["https://example.test", "example.test:443", "example.test/path", "exam ple.test", "-example.test", "example..test", "*.example.test"]) {
      const error = problemsOf({ ...production, ...realSite, TURNSTILE_HOSTNAMES: `example.test,${bad}` });
      expect(error.problems).toHaveLength(1);
      expect(error.problems[0]).toStartWith("TURNSTILE_HOSTNAMES");
      expect(error.message).not.toContain(bad);
    }
  });

  test("봇 확인 주소: 개발에서는 없어도 되고, 시험용 키일 때는 보지 않는다고 알린다", () => {
    expect(loadConfig({ ...full, ...realSecrets }).turnstileHostnames).toEqual([]);
    expect(loadConfig({ ...full, ...realSite }).turnstileHostnames).toEqual(["example.test"]);
    const withTestKey = loadConfig({ ...full, SESSION_SECRET: realSecrets.SESSION_SECRET, TURNSTILE_HOSTNAMES: "example.test" });
    expect(withTestKey.turnstileHostnames).toEqual([]);
    expect(withTestKey.notices.join(" ")).toContain("TURNSTILE_HOSTNAMES");
  });

  test("운영: Cloudflare 시험용 키는 거절한다", () => {
    const error = problemsOf({ ...production, ...realSite, TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA" });
    expect(error.problems).toEqual(["TURNSTILE_SECRET_KEY: 시험용 키입니다 (운영에서는 실제 키여야 합니다)"]);
  });

  test("짧은 서명 키는 거절하고 값을 되풀이하지 않는다", () => {
    const error = problemsOf({ ...full, SESSION_SECRET: "short-secret" });
    expect(error.problems).toEqual(["SESSION_SECRET: 32자 이상이어야 합니다"]);
    expect(error.message).not.toContain("short-secret");
  });

  test("방문자 주소 헤더 이름", () => {
    expect(loadConfig({ ...full, API_CLIENT_IP_HEADER: "CF-Connecting-IP" }).clientIpHeader).toBe("cf-connecting-ip");
    expect(loadConfig(full).clientIpHeader).toBeUndefined();
    expect(problemsOf({ ...full, API_CLIENT_IP_HEADER: "bad header" }).problems[0]).toStartWith("API_CLIENT_IP_HEADER");
  });
});
