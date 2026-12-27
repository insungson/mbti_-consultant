import { createRoute, z } from "@hono/zod-openapi";
import { prepareAdvice, streamAdvice, type ProvidersFile } from "@repo/core/chatbot";
import { createApp, type V1App } from "../src/app";
import { createEventCounter } from "../src/events";
import type { AdviceService } from "../src/routes/chat";
import { createSessionSigner } from "../src/session";
import type { TurnstileResult } from "../src/turnstile";
import { createBurstLimiter, createUsageLimiter, type UsageLimits } from "../src/usage";
import { ApiError } from "../src/errors";
import { requireDevice } from "../src/middleware/identity";

export const FIXED_NOW = new Date("2026-12-26T03:00:00.000Z");
export const BASE = "http://api.test/api/v1";

const echoRoute = createRoute({
  method: "post",
  path: "/_test/echo",
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: z.object({ message: z.string().max(20) }) } },
    },
  },
  responses: { 200: { description: "ok" } },
});

/** 상담이 필요 없는 테스트용: 부르면 실패한다 */
const noAdvice: AdviceService = {
  prepare: () => Promise.reject(new Error("이 테스트는 상담을 부르지 않는다")),
  stream: () => {
    throw new Error("이 테스트는 상담을 부르지 않는다");
  },
};

/** 실제 프롬프트 조립 + 주어진 제공자 설정(가짜 제공자)으로 부르는 상담 */
export function adviceWith(providers: () => ProvidersFile, env: Record<string, string | undefined>): AdviceService {
  return {
    prepare: prepareAdvice,
    stream: (prepared, opts) => streamAdvice(prepared, { ...opts, providers: providers(), env }),
  };
}

export const TEST_SECRET = "test-secret-not-a-real-one-0123456789abcdef";
export const DEVICE = "3f2b8c1e-9d4a-4b7c-8e21-0a1b2c3d4e5f";
export const SESSION_TTL_SECONDS = 3600;
const NO_LIMITS: UsageLimits = { perDevicePerDay: 1e9, perIpPerDay: 1e9, perDevicePerMinute: 1e9, globalPerDay: 1e9 };

/** FIXED_NOW 에 받은 세션 토큰이 든 헤더 (makeApp 과 같은 비밀값) */
export function authHeaders(deviceId: string = DEVICE, at: Date = FIXED_NOW): Record<string, string> {
  const signer = createSessionSigner({ secret: TEST_SECRET, ttlSeconds: SESSION_TTL_SECONDS, now: () => at });
  return { "X-Device-Id": deviceId, "X-Session-Token": signer.issue(deviceId).token };
}

export interface AppOptions {
  extend?: (v1: V1App) => void;
  advice?: AdviceService;
  /** 주지 않으면 한도에 걸리지 않는다 */
  limits?: Partial<UsageLimits>;
  /** 카운터 파일. 기본은 메모리 */
  usagePath?: string;
  turnstile?: (token: string) => TurnstileResult;
  issuePerIpPerMinute?: number;
  /** 분석 이벤트 카운터 파일. 기본은 메모리 */
  eventsPath?: string;
  eventsPerIpPerMinute?: number;
  clientIpHeader?: string;
}

/** 실제 앱에 테스트용 경로를 더한 것. 로그는 lines 에 쌓이고 시각은 setNow 로 옮긴다 */
export function makeApp(options: AppOptions | ((v1: V1App) => void) = {}, adviceArg?: AdviceService) {
  const opts: AppOptions = typeof options === "function" ? { extend: options } : options;
  const lines: string[] = [];
  let current = FIXED_NOW;
  const now = () => current;
  const sessions = createSessionSigner({ secret: TEST_SECRET, ttlSeconds: SESSION_TTL_SECONDS, now });
  const usage = createUsageLimiter({
    path: opts.usagePath ?? ":memory:",
    secret: TEST_SECRET,
    limits: { ...NO_LIMITS, ...opts.limits },
    now,
  });
  const issueBurst = createBurstLimiter({ perMinute: opts.issuePerIpPerMinute ?? 1e9, now });
  const events = createEventCounter({ path: opts.eventsPath ?? ":memory:", now });
  const eventBurst = createBurstLimiter({ perMinute: opts.eventsPerIpPerMinute ?? 1e9, now });
  const turnstileTokens: string[] = [];
  const app = createApp(
    {
      promptVersion: "9.9.9",
      advice: adviceArg ?? opts.advice ?? noAdvice,
      sessions,
      verifyTurnstile: async (token) => {
        turnstileTokens.push(token);
        return opts.turnstile?.(token) ?? "ok";
      },
      usage,
      issueLimit: (ip) => issueBurst.take(ip),
      events,
      eventLimit: (ip) => eventBurst.take(ip),
      clientIpHeader: opts.clientIpHeader,
      log: (line) => lines.push(line),
      now,
    },
    (v1) => {
      v1.openapi(echoRoute, (c) => c.json({ length: c.req.valid("json").message.length }, 200));
      v1.get("/_test/device", requireDevice, (c) => c.json({ deviceId: c.get("deviceId") }));
      v1.post("/_test/throw", async (c) => {
        // 본문을 설명에 담아 던진다: 로그와 응답에 새어 나가면 안 된다
        throw new TypeError(`처리 실패: ${await c.req.text()}`);
      });
      v1.get("/_test/throw-string", () => {
        throw "문자열을 던짐";
      });
      v1.get("/_test/api-error", () => {
        throw new ApiError("invalid_request");
      });
      v1.get("/_test/fields", (c) => {
        Object.assign(c.get("logFields"), {
          personaId: "relationship",
          providerId: "cloudflare",
          promptVersion: "2.7.0",
          inputTokens: 1200,
          outputTokens: 340,
        });
        return c.json({ ok: true });
      });
      opts.extend?.(v1);
    },
  );
  return {
    lines,
    sessions,
    usage,
    events,
    turnstileTokens,
    setNow: (date: Date) => {
      current = date;
    },
    /** ip: 연결한 쪽 주소 (서버가 넣어 주는 값) */
    request: (path: string, init?: RequestInit, ip?: string) => app.request(`${BASE}${path}`, init, { ip }),
    raw: (url: string, init?: RequestInit) => app.request(url, init, {}),
  };
}

export function postJson(body: string, headers: Record<string, string> = {}): RequestInit {
  return { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body };
}
