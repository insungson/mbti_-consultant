// 오류 응답은 한 가지 모양이다: { error: { code, message } } (architecture.md §6.2 규칙 5)
// 화면에 보이는 문구는 웹이 code 로 고른다(data/flow-copy.json). message 는 개발자가 읽는 설명이다.

import { z } from "@hono/zod-openapi";
import type { ContentfulStatusCode } from "hono/utils/http-status";

/** 코드와 기본 상태 · 설명. 코드는 더하기만 하고 뜻을 바꾸지 않는다 */
export const ERRORS = {
  invalid_request: { status: 400, message: "요청 형식이 올바르지 않습니다." },
  not_found: { status: 404, message: "없는 주소입니다." },
  method_not_allowed: { status: 405, message: "이 주소에서 쓸 수 없는 메서드입니다." },
  message_too_long: { status: 400, message: "메시지가 너무 깁니다." },
  provider_unavailable: { status: 503, message: "지금 상담 모델에 연결하지 못했습니다." },
  session_required: { status: 401, message: "세션 토큰이 없거나 만료됐습니다. POST /session 으로 다시 받으세요." },
  verification_failed: { status: 403, message: "봇 확인을 통과하지 못했습니다." },
  verification_unavailable: { status: 503, message: "지금 봇 확인을 할 수 없습니다." },
  rate_limited: { status: 429, message: "사용 한도를 넘었습니다." },
  internal: { status: 500, message: "서버에서 처리하지 못했습니다." },
} as const satisfies Record<string, { status: ContentfulStatusCode; message: string }>;

export type ErrorCode = keyof typeof ERRORS;

export const ErrorSchema = z
  .object({
    error: z.object({
      code: z.string().openapi({
        example: "invalid_request",
        description:
          "오류 종류. 값은 늘어날 수 있으므로 모르는 값은 internal 처럼 다룬다. 지금 쓰는 값: " +
          Object.keys(ERRORS).join(", "),
      }),
      message: z.string().openapi({
        example: ERRORS.invalid_request.message,
        description: "개발자가 읽는 설명. 화면에 그대로 보이지 않는다",
      }),
      max: z
        .number()
        .int()
        .optional()
        .openapi({ example: 500, description: "message_too_long 일 때: 보낼 수 있는 최대 글자 수" }),
      scope: z.string().optional().openapi({
        example: "device",
        description:
          "rate_limited 일 때: 어느 한도인지. device 기기당 하루 · ip 같은 회선 하루 · global 서비스 전체 하루 · burst 짧은 시간에 너무 자주",
      }),
      retryAt: z.iso
        .datetime()
        .optional()
        .openapi({ example: "2026-12-26T15:00:00.000Z", description: "rate_limited 일 때: 다시 쓸 수 있는 시각 (ISO 8601, UTC)" }),
    }),
  })
  .openapi("Error");

export type ErrorBody = z.infer<typeof ErrorSchema>;
export type ErrorExtra = { max?: number; scope?: string; retryAt?: string };

/** 정해진 코드로 끝내는 오류. 그 밖의 예외는 모두 internal 이 된다 */
export class ApiError extends Error {
  readonly status: ContentfulStatusCode;

  constructor(
    readonly code: ErrorCode,
    message: string = ERRORS[code].message,
    /** 코드에 딸린 값 (message_too_long 의 max, rate_limited 의 scope · retryAt) */
    readonly extra: ErrorExtra = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = ERRORS[code].status;
  }
}

export function errorBody(
  code: ErrorCode,
  message: string = ERRORS[code].message,
  extra: ErrorExtra = {},
): ErrorBody {
  return { error: { code, message, ...extra } };
}

/** HTTP 상태만 아는 오류(Hono 가 던지는 것)를 코드로 옮긴다 */
export function codeForStatus(status: number): ErrorCode {
  if (status === 404) return "not_found";
  if (status === 405) return "method_not_allowed";
  if (status >= 400 && status < 500) return "invalid_request";
  return "internal";
}

/** OpenAPI 의 오류 응답 한 줄 */
export function errorResponse(description: string) {
  return { description, content: { "application/json": { schema: ErrorSchema } } };
}
