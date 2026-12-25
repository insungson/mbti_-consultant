import type { MiddlewareHandler } from "hono";
import { ApiError } from "../errors";
import type { AppEnv } from "../types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isDeviceId(value: string | undefined): value is string {
  return value !== undefined && UUID.test(value);
}

/**
 * 신원 확인은 여기 한 곳에서 한다 (architecture.md §6.2 규칙 3).
 * 지금은 X-Device-Id(익명 UUID)만 받는다. 로그인이 생기면 Authorization: Bearer 를 이 자리에 더한다.
 */
export const requireDevice: MiddlewareHandler<AppEnv> = async (c, next) => {
  const id = c.req.header("x-device-id");
  if (!isDeviceId(id)) {
    throw new ApiError("invalid_request", "X-Device-Id 헤더가 없거나 UUID 형식이 아닙니다.");
  }
  c.set("deviceId", id.toLowerCase());
  await next();
};
