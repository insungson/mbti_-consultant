import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../types";

/**
 * 요청마다 id 를 새로 만든다. 보낸 쪽이 준 값은 쓰지 않는다(로그에 임의의 글자가 들어가지 않게).
 * 응답의 X-Request-Id 로 돌려준다.
 */
export const requestId: MiddlewareHandler<AppEnv> = async (c, next) => {
  const id = crypto.randomUUID();
  c.set("requestId", id);
  c.header("X-Request-Id", id);
  await next();
};
