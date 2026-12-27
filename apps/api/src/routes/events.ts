// POST /events — 분석 이벤트 하나를 받아 횟수를 하나 더한다 (docs/plan/stage3_plan.md P7 · 3-4)
// 누가 보냈는지 묻지 않는다: 기기 id · 세션 토큰을 받지 않고, 주소는 몰아 보내기를 막는 데만 쓴다(해시해서 메모리에 1분).
// 정의(@repo/core/analytics)에 없는 이름 · 속성 · 값은 세지 않고 거절한다.

import { createRoute, z } from "@hono/zod-openapi";
import { bodyLimit } from "hono/body-limit";
import { ANALYTICS_EVENT_NAMES, toAnalyticsCount } from "@repo/core/analytics";
import type { V1App } from "../app";
import { ApiError, errorResponse } from "../errors";
import type { EventCounter } from "../events";
import { clientIp } from "../middleware/session";

export const EventRequestSchema = z
  .strictObject({
    event: z.enum(ANALYTICS_EVENT_NAMES).openapi({ description: "이벤트 이름. 정해진 것만 받는다" }),
    props: z
      .record(z.string().max(32), z.union([z.string().max(32), z.number().int()]))
      .optional()
      .openapi({
        example: { page: 3 },
        description:
          "이벤트마다 정해진 속성. 값은 정해진 몇 가지 중 하나여야 한다(유형 코드 · 상담사 id · 섹션 id · 쪽 번호 등). " +
          "빠졌거나 남는 속성, 목록에 없는 값이면 invalid_request 다",
      }),
  })
  .openapi("EventRequest");

export const eventsRoute = createRoute({
  method: "post",
  path: "/events",
  operationId: "postEvent",
  summary: "분석 이벤트를 하나 센다",
  description:
    "서버에는 날짜 · 이벤트 이름 · 속성 값마다의 횟수만 남는다. 기기 id · 세션 토큰은 보내지 않는다. " +
    "보내는 쪽은 실패해도 다시 보내지 않고 화면을 멈추지 않는다.",
  tags: ["events"],
  middleware: [bodyLimit({ maxSize: 2 * 1024, onError: () => { throw new ApiError("invalid_request"); } })] as const,
  request: {
    body: { required: true, content: { "application/json": { schema: EventRequestSchema } } },
  },
  responses: {
    204: { description: "셌다 (본문 없음)" },
    400: errorResponse("정해진 이벤트가 아님 (invalid_request)"),
    429: errorResponse("너무 자주 보냄 (rate_limited, scope burst). 이 이벤트는 세지 않았다"),
    500: errorResponse("서버 오류"),
  },
});

export interface EventsDeps {
  events: EventCounter;
  /** 같은 회선에서 너무 자주 보내는지 */
  eventLimit: (ip: string) => { ok: true } | { ok: false; retryAt: Date };
  clientIpHeader?: string;
}

export function registerEvents(v1: V1App, deps: EventsDeps): void {
  v1.openapi(eventsRoute, (c) => {
    const body = c.req.valid("json");

    const limit = deps.eventLimit(clientIp(c, deps.clientIpHeader));
    if (!limit.ok) {
      c.get("logFields").limitScope = "burst";
      throw new ApiError("rate_limited", undefined, { scope: "burst", retryAt: limit.retryAt.toISOString() });
    }

    const entry = toAnalyticsCount(body.event, body.props);
    if (!entry) throw new ApiError("invalid_request");
    deps.events.add(entry);
    return c.body(null, 204);
  });
}
