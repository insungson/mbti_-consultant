import type { MiddlewareHandler } from "hono";
import { routePath } from "hono/route";
import { formatRequestLog, type LogSink } from "../log";
import type { AppEnv } from "../types";

/**
 * 요청 하나에 로그 한 줄. 주소는 등록한 경로 모양으로만 남긴다
 * (맞는 경로가 없으면 "(unmatched)"). 실제 주소 · 쿼리 · 헤더 · 본문은 읽지 않는다.
 */
export function requestLog(sink: LogSink, now: () => Date): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const started = performance.now();
    c.set("logFields", {});

    let held = false;
    let written = false;
    const write = () => {
      if (written) return;
      written = true;
      const matched = routePath(c, -1);
      sink(
        formatRequestLog({
          ...c.get("logFields"),
          time: now().toISOString(),
          requestId: c.get("requestId"),
          method: c.req.method,
          route: matched.includes("*") ? "(unmatched)" : matched,
          status: c.res.status,
          durationMs: Math.round(performance.now() - started),
        }),
      );
    };
    c.set("holdLog", () => {
      held = true;
      return write;
    });

    await next();
    if (!held) write();
  };
}
