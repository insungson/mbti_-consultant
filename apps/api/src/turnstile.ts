// 봇 확인: 웹의 Turnstile 토큰을 Cloudflare 에 확인한다 (architecture.md §6.2 규칙 4)
// 앱의 무결성 토큰(Play Integrity · App Attest)은 나중에 같은 자리(POST /session)에 더한다.

export const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Cloudflare 가 공개한 시험용 키. 언제나 통과한다. 개발 · 테스트에서만 쓴다 */
export const TURNSTILE_TEST_SECRET = "1x0000000000000000000000000000000AA";
const TEST_SECRET = /^[123]x0{10,}AA$/;

export function isTurnstileTestSecret(secret: string): boolean {
  return TEST_SECRET.test(secret);
}

/** ok: 통과 / rejected: Turnstile 이 거절 / unavailable: 확인하지 못함(연결 실패 · 설정 오류) */
export type TurnstileResult = "ok" | "rejected" | "unavailable";
export type TurnstileVerifier = (token: string) => Promise<TurnstileResult>;

/** 우리 쪽 설정이 틀렸을 때의 오류 코드. 사용자를 탓하지 않는다 */
const CONFIG_ERRORS = new Set(["missing-input-secret", "invalid-input-secret", "internal-error", "bad-request"]);

export function createTurnstileVerifier(opts: {
  secret: string;
  url?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}): TurnstileVerifier {
  return async (token) => {
    try {
      const res = await (opts.fetch ?? fetch)(opts.url ?? SITEVERIFY_URL, {
        method: "POST",
        // 방문자의 IP 는 보내지 않는다(선택 항목이다)
        body: new URLSearchParams({ secret: opts.secret, response: token }),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 5000),
      });
      if (!res.ok) return "unavailable";
      const data = (await res.json()) as { success?: boolean; "error-codes"?: string[] };
      if (data.success === true) return "ok";
      return (data["error-codes"] ?? []).some((code) => CONFIG_ERRORS.has(code)) ? "unavailable" : "rejected";
    } catch {
      return "unavailable";
    }
  };
}
