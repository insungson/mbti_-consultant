import type { Context, MiddlewareHandler } from "hono";
import { ApiError } from "../errors";
import type { SessionSigner } from "../session";
import type { AppEnv } from "../types";

/**
 * 봇 확인을 통과한 기기인지 본다 (architecture.md §6.2 규칙 4). requireDevice 뒤에 둔다.
 * 토큰이 없거나 · 만료됐거나 · 다른 기기 id 로 받은 것이면 401 이고, 받는 쪽은 POST /session 으로 다시 받는다.
 */
export function requireSession(sessions: SessionSigner): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (!sessions.verify(c.req.header("x-session-token"), c.get("deviceId"))) {
      throw new ApiError("session_required");
    }
    await next();
  };
}

/**
 * 한도를 셀 때 쓰는 방문자 주소. Tunnel 뒤에서는 연결한 쪽이 늘 이 컴퓨터라서,
 * 설정한 헤더(API_CLIENT_IP_HEADER, 예: cf-connecting-ip)를 먼저 본다.
 */
export function clientIp(c: Context<AppEnv>, header: string | undefined): string {
  return (header && c.req.header(header)) || c.env?.ip || "unknown";
}
