// 세션 토큰 · Turnstile 확인 (docs/plan/stage2_plan.md 2-3, P7)
import { afterAll, describe, expect, test } from "bun:test";
import { createSessionSigner } from "../src/session";
import { SITEVERIFY_URL, TURNSTILE_TEST_SECRET, createTurnstileVerifier, isTurnstileTestSecret } from "../src/turnstile";
import { DEVICE, FIXED_NOW, TEST_SECRET } from "./helpers";

const OTHER_DEVICE = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d";

describe("세션 토큰", () => {
  let current = FIXED_NOW;
  const signer = createSessionSigner({ secret: TEST_SECRET, ttlSeconds: 3600, now: () => current });
  const { token, expiresAt } = signer.issue(DEVICE);

  test("받은 기기 id 로만 통과한다", () => {
    expect(signer.verify(token, DEVICE)).toBe(true);
    expect(signer.verify(token, OTHER_DEVICE)).toBe(false);
  });

  test("만료 시각은 발급 + 유효 시간이고, 지나면 통과하지 못한다", () => {
    expect(expiresAt.getTime()).toBe(FIXED_NOW.getTime() + 3600_000);
    current = new Date(expiresAt.getTime() - 1000);
    expect(signer.verify(token, DEVICE)).toBe(true);
    current = expiresAt;
    expect(signer.verify(token, DEVICE)).toBe(false);
    current = FIXED_NOW;
  });

  test("고친 토큰은 통과하지 못한다 (만료 시각을 늘림 · 서명을 바꿈)", () => {
    const [version, expires, signature] = token.split(".") as [string, string, string];
    expect(signer.verify(`${version}.${Number(expires) + 86400}.${signature}`, DEVICE)).toBe(false);
    const flipped = signature.slice(0, -1) + (signature.endsWith("A") ? "B" : "A");
    expect(signer.verify(`${version}.${expires}.${flipped}`, DEVICE)).toBe(false);
    expect(signer.verify(`s0.${expires}.${signature}`, DEVICE)).toBe(false);
  });

  test("다른 비밀값으로 만든 토큰은 통과하지 못한다", () => {
    const other = createSessionSigner({ secret: `${TEST_SECRET}-other`, ttlSeconds: 3600, now: () => FIXED_NOW });
    expect(signer.verify(other.issue(DEVICE).token, DEVICE)).toBe(false);
  });

  test.each([undefined, "", "abc", "s1.", "s1..", "s1.x.y", "s1.99999999999999999999.AAAA", `${"a".repeat(300)}`, "s1.1.2.3"])(
    "모양이 다른 값 %p 은 통과하지 못한다",
    (value) => {
      expect(signer.verify(value, DEVICE)).toBe(false);
    },
  );

  test("토큰에 기기 id 와 비밀값이 들어 있지 않다", () => {
    expect(token).not.toContain(DEVICE);
    expect(token).not.toContain(TEST_SECRET);
    expect(token).toMatch(/^s1\.\d+\.[A-Za-z0-9_-]{43}$/);
  });
});

describe("Turnstile 확인", () => {
  const seen: { contentType: string | null; body: string }[] = [];
  let reply: () => Response | Promise<Response> = () => Response.json({ success: true });
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(req) {
      seen.push({ contentType: req.headers.get("content-type"), body: await req.text() });
      return reply();
    },
  });
  afterAll(() => server.stop(true));
  const verify = createTurnstileVerifier({ secret: "the-secret", url: `http://127.0.0.1:${server.port}/siteverify`, timeoutMs: 150 });

  test("통과: 비밀 키와 토큰만 보낸다 (방문자 주소는 보내지 않는다)", async () => {
    reply = () => Response.json({ success: true, hostname: "example.test" });
    expect(await verify("XXXX.DUMMY.TOKEN.XXXX")).toBe("ok");
    const last = seen.at(-1)!;
    expect(last.contentType).toContain("application/x-www-form-urlencoded");
    expect(Object.fromEntries(new URLSearchParams(last.body))).toEqual({
      secret: "the-secret",
      response: "XXXX.DUMMY.TOKEN.XXXX",
    });
  });

  test.each([["invalid-input-response"], ["timeout-or-duplicate"], []])("거절 %p → rejected", async (...codes) => {
    reply = () => Response.json({ success: false, "error-codes": codes });
    expect(await verify("t")).toBe("rejected");
  });

  test.each(["invalid-input-secret", "missing-input-secret", "internal-error"])(
    "우리 쪽 설정 · Cloudflare 오류 %s → unavailable (사용자를 탓하지 않는다)",
    async (code) => {
      reply = () => Response.json({ success: false, "error-codes": [code] });
      expect(await verify("t")).toBe("unavailable");
    },
  );

  test("오류 상태 · JSON 이 아님 · 응답 없음 · 연결 실패 → unavailable", async () => {
    reply = () => new Response("oops", { status: 500 });
    expect(await verify("t")).toBe("unavailable");
    reply = () => new Response("<html>", { status: 200 });
    expect(await verify("t")).toBe("unavailable");
    reply = () => new Promise<Response>(() => {});
    expect(await verify("t")).toBe("unavailable");
    const unreachable = createTurnstileVerifier({ secret: "s", url: "http://127.0.0.1:9/siteverify", timeoutMs: 150 });
    expect(await unreachable("t")).toBe("unavailable");
  });

  test("주소 확인: 정한 주소에서 푼 토큰만 통과시킨다 (대소문자는 가리지 않는다)", async () => {
    const strict = createTurnstileVerifier({
      secret: "the-secret",
      hostnames: ["example.test", "WWW.example.test"],
      url: `http://127.0.0.1:${server.port}/siteverify`,
      timeoutMs: 150,
    });
    for (const hostname of ["example.test", "www.example.test", "Example.TEST"]) {
      reply = () => Response.json({ success: true, hostname });
      expect(await strict("t")).toBe("ok");
    }
    // 다른 사이트 · 뒤에 붙인 이름 · 앞에 붙인 이름 · 포트 · 주소 없음 · 글자가 아님
    for (const hostname of ["other.test", "example.test.evil.test", "evil-example.test", "example.test:443", "", undefined, 1, ["example.test"]]) {
      reply = () => Response.json({ success: true, hostname });
      expect(await strict("t")).toBe("wrong_hostname");
    }
    // 거절 · 설정 오류는 그대로다
    reply = () => Response.json({ success: false, hostname: "example.test", "error-codes": ["timeout-or-duplicate"] });
    expect(await strict("t")).toBe("rejected");
    reply = () => Response.json({ success: false, "error-codes": ["invalid-input-secret"] });
    expect(await strict("t")).toBe("unavailable");
  });

  test("주소 목록이 없으면 보지 않는다 (개발: 시험용 키는 언제나 example.com 이라고 답한다)", async () => {
    reply = () => Response.json({ success: true, hostname: "example.com" });
    expect(await verify("t")).toBe("ok");
    reply = () => Response.json({ success: true });
    expect(await verify("t")).toBe("ok");
  });

  test("기본 주소와 시험용 키", () => {
    expect(SITEVERIFY_URL).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(isTurnstileTestSecret(TURNSTILE_TEST_SECRET)).toBe(true);
    expect(isTurnstileTestSecret("2x0000000000000000000000000000000AA")).toBe(true);
    expect(isTurnstileTestSecret("0x4AAAAAAAxxxxxxxxxxxxxxxxxxxxxxxxx")).toBe(false);
  });
});
