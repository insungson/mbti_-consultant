import { createRoute, z } from "@hono/zod-openapi";
import { errorResponse } from "../errors";

export const HealthSchema = z
  .object({
    status: z.string().openapi({ example: "ok", description: "ok 이면 정상" }),
    promptVersion: z
      .string()
      .openapi({ example: "2.7.0", description: "지금 쓰는 상담 프롬프트 버전" }),
    time: z.iso.datetime().openapi({ example: "2026-12-26T03:00:00.000Z", description: "서버 시각 (ISO 8601, UTC)" }),
  })
  .openapi("Health");

export const healthRoute = createRoute({
  method: "get",
  path: "/health",
  operationId: "getHealth",
  summary: "서버가 살아 있는지 확인한다",
  description: "밖에서 감시할 때 부르는 주소. 모델 제공자는 부르지 않는다.",
  tags: ["system"],
  responses: {
    200: {
      description: "정상",
      content: { "application/json": { schema: HealthSchema } },
    },
    500: errorResponse("서버 오류"),
  },
});
