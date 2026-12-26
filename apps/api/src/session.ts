// 세션 토큰: 봇 확인(Turnstile)을 한 번 통과한 기기에 주는 짧은 서명 토큰 (docs/plan/stage2_plan.md P7)
// 서버에 저장하지 않는다. 기기 id 에 묶여 있어 다른 기기 id 로는 쓸 수 없다.

import { createHmac, timingSafeEqual } from "node:crypto";

export interface SessionSigner {
  issue(deviceId: string): { token: string; expiresAt: Date };
  verify(token: string | undefined, deviceId: string): boolean;
}

const VERSION = "s1";

export function createSessionSigner(opts: { secret: string; ttlSeconds: number; now: () => Date }): SessionSigner {
  const sign = (expiresAtSeconds: number, deviceId: string): Buffer =>
    createHmac("sha256", opts.secret).update(`session:${VERSION}:${expiresAtSeconds}:${deviceId}`).digest();

  return {
    issue(deviceId) {
      const expiresAtSeconds = Math.floor(opts.now().getTime() / 1000) + opts.ttlSeconds;
      return {
        token: `${VERSION}.${expiresAtSeconds}.${sign(expiresAtSeconds, deviceId).toString("base64url")}`,
        expiresAt: new Date(expiresAtSeconds * 1000),
      };
    },
    verify(token, deviceId) {
      if (!token || token.length > 200) return false;
      const [version, expires, signature, ...rest] = token.split(".");
      if (version !== VERSION || !expires || !signature || rest.length > 0) return false;
      if (!/^\d{1,12}$/.test(expires)) return false;
      const expiresAtSeconds = Number(expires);
      if (expiresAtSeconds * 1000 <= opts.now().getTime()) return false;
      const given = Buffer.from(signature, "base64url");
      const expected = sign(expiresAtSeconds, deviceId);
      return given.length === expected.length && timingSafeEqual(given, expected);
    },
  };
}
