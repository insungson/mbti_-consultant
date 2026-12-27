// 봇 확인: 웹의 Turnstile 토큰을 Cloudflare 에 확인한다 (architecture.md §6.2 규칙 4)
// 앱의 무결성 토큰(Play Integrity · App Attest)은 나중에 같은 자리(POST /session)에 더한다.

export const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Cloudflare 가 공개한 시험용 키. 언제나 통과한다. 개발 · 테스트에서만 쓴다 */
export const TURNSTILE_TEST_SECRET = "1x0000000000000000000000000000000AA";
const TEST_SECRET = /^[123]x0{10,}AA$/;

export function isTurnstileTestSecret(secret: string): boolean {
  return TEST_SECRET.test(secret);
}

/**
 * ok: 통과 / rejected: Turnstile 이 거절 / wrong_hostname: 통과했지만 우리 주소에서 푼 것이 아님 /
 * unavailable: 확인하지 못함(연결 실패 · 설정 오류)
 */
export type TurnstileResult = "ok" | "rejected" | "wrong_hostname" | "unavailable";
export type TurnstileVerifier = (token: string) => Promise<TurnstileResult>;

/** 우리 쪽 설정이 틀렸을 때의 오류 코드. 사용자를 탓하지 않는다 */
const CONFIG_ERRORS = new Set(["missing-input-secret", "invalid-input-secret", "internal-error", "bad-request"]);

/** 주소 이름만(scheme · 포트 · 경로 없이). 소문자로 견준다 */
const HOSTNAME = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/;

export function isHostname(value: string): boolean {
  return HOSTNAME.test(value);
}

export function createTurnstileVerifier(opts: {
  secret: string;
  /**
   * 확인 응답의 hostname 이 이 가운데 하나여야 통과시킨다(다른 사이트에서 받은 토큰을 가져와 쓰지 못하게).
   * 비어 있으면 보지 않는다 — 시험용 키는 언제나 example.com 이라고 답해서 개발에서는 볼 수 없다.
   */
  hostnames?: readonly string[];
  url?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}): TurnstileVerifier {
  const hostnames = (opts.hostnames ?? []).map((name) => name.toLowerCase());
  return async (token) => {
    try {
      const res = await (opts.fetch ?? fetch)(opts.url ?? SITEVERIFY_URL, {
        method: "POST",
        // 방문자의 IP 는 보내지 않는다(선택 항목이다)
        body: new URLSearchParams({ secret: opts.secret, response: token }),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 5000),
      });
      if (!res.ok) return "unavailable";
      const data = (await res.json()) as { success?: boolean; hostname?: unknown; "error-codes"?: string[] };
      if (data.success === true) {
        if (hostnames.length === 0) return "ok";
        // 주소가 없는 응답도 통과시키지 않는다(막는 쪽이 기본)
        return typeof data.hostname === "string" && hostnames.includes(data.hostname.toLowerCase()) ? "ok" : "wrong_hostname";
      }
      return (data["error-codes"] ?? []).some((code) => CONFIG_ERRORS.has(code)) ? "unavailable" : "rejected";
    } catch {
      return "unavailable";
    }
  };
}
