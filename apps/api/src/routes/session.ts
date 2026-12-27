// POST /session — 봇 확인(Turnstile)을 한 번 통과하면 짧은 세션 토큰을 준다 (docs/plan/stage2_plan.md P7)
// Turnstile 토큰은 한 번만 쓸 수 있어서 메시지마다 확인하지 않는다.

import { createRoute, z } from "@hono/zod-openapi";
import { bodyLimit } from "hono/body-limit";
import type { V1App } from "../app";
import { ApiError, errorResponse } from "../errors";
import { requireDevice } from "../middleware/identity";
import { clientIp } from "../middleware/session";
import type { SessionSigner } from "../session";
import type { TurnstileVerifier } from "../turnstile";

export const SessionRequestSchema = z
  .object({
    turnstileToken: z.string().min(1).max(4096).openapi({ description: "웹의 Turnstile 위젯이 준 토큰 (한 번만 쓸 수 있다)" }),
  })
  .openapi("SessionRequest");

export const SessionSchema = z
  .object({
    sessionToken: z.string().openapi({ description: "POST /chat 의 X-Session-Token 으로 보낸다. 받은 기기 id 로만 쓸 수 있다" }),
    expiresAt: z.iso.datetime().openapi({ example: "2026-12-26T04:00:00.000Z", description: "만료 시각 (ISO 8601, UTC)" }),
  })
  .openapi("Session");

export const sessionRoute = createRoute({
  method: "post",
  path: "/session",
  operationId: "postSession",
  summary: "봇 확인을 통과하고 세션 토큰을 받는다",
  description:
    "대화를 시작할 때, 그리고 POST /chat 이 session_required(401)를 줄 때 부른다. " +
    "앱의 무결성 토큰은 나중에 이 요청에 칸을 더해 받는다.",
  tags: ["session"],
  middleware: [bodyLimit({ maxSize: 16 * 1024, onError: () => { throw new ApiError("invalid_request"); } }), requireDevice] as const,
  request: {
    headers: z.object({
      "x-device-id": z.string().openapi({ format: "uuid", description: "기기마다 한 번 만든 익명 UUID" }),
    }),
    body: { required: true, content: { "application/json": { schema: SessionRequestSchema } } },
  },
  responses: {
    200: { description: "세션 토큰", content: { "application/json": { schema: SessionSchema } } },
    400: errorResponse("입력이 틀림 (invalid_request)"),
    403: errorResponse("봇 확인을 통과하지 못함 (verification_failed). 위젯을 다시 돌려 새 토큰으로 보낸다"),
    429: errorResponse("너무 자주 부름 (rate_limited, scope burst)"),
    503: errorResponse("지금 봇 확인을 할 수 없음 (verification_unavailable)"),
    500: errorResponse("서버 오류"),
  },
});

export interface SessionDeps {
  sessions: SessionSigner;
  verifyTurnstile: TurnstileVerifier;
  /** 같은 회선에서 발급을 너무 자주 부르는지 */
  issueLimit: (ip: string) => { ok: true } | { ok: false; retryAt: Date };
  clientIpHeader?: string;
}

export function registerSession(v1: V1App, deps: SessionDeps): void {
  v1.openapi(sessionRoute, async (c) => {
    const { turnstileToken } = c.req.valid("json");

    const limit = deps.issueLimit(clientIp(c, deps.clientIpHeader));
    if (!limit.ok) {
      c.get("logFields").limitScope = "burst";
      throw new ApiError("rate_limited", undefined, { scope: "burst", retryAt: limit.retryAt.toISOString() });
    }

    const result = await deps.verifyTurnstile(turnstileToken);
    if (result === "wrong_hostname") {
      // 응답은 거절과 같다. 로그에만 까닭을 남긴다(받은 주소는 남기지 않는다)
      c.get("logFields").verifyFailure = "hostname";
      throw new ApiError("verification_failed");
    }
    if (result === "rejected") throw new ApiError("verification_failed");
    if (result === "unavailable") throw new ApiError("verification_unavailable");

    const { token, expiresAt } = deps.sessions.issue(c.get("deviceId"));
    return c.json({ sessionToken: token, expiresAt: expiresAt.toISOString() }, 200);
  });
}
