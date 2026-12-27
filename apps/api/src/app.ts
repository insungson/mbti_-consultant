// API 서버 본체. 주소는 모두 /api/v1 아래다 (docs/plan/stage2_plan.md §3).
// 계약(openapi.json)은 여기 등록한 경로에서 만든다.

import { OpenAPIHono } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import { methodNotAllowed } from "hono/method-not-allowed";
import { ApiError, codeForStatus, errorBody } from "./errors";
import { describeError, type LogSink } from "./log";
import { requestId } from "./middleware/requestId";
import { requestLog } from "./middleware/requestLog";
import { registerChat, type AdviceService } from "./routes/chat";
import { registerEvents } from "./routes/events";
import { healthRoute } from "./routes/health";
import { registerSession } from "./routes/session";
import type { EventCounter } from "./events";
import type { SessionSigner } from "./session";
import type { TurnstileVerifier } from "./turnstile";
import type { UsageLimiter } from "./usage";
import type { AppEnv } from "./types";

export const API_BASE = "/api/v1";

export interface AppDeps {
  /** data/chatbot-prompts.json 의 _meta.version */
  promptVersion: string;
  /** 프롬프트 조립 · 제공자 호출 (@repo/core/chatbot) */
  advice: AdviceService;
  /** 세션 토큰 만들기 · 확인 */
  sessions: SessionSigner;
  /** 봇 확인 (Turnstile) */
  verifyTurnstile: TurnstileVerifier;
  /** 사용 한도 카운터 */
  usage: UsageLimiter;
  /** 세션 발급을 너무 자주 부르는지 (회선마다) */
  issueLimit: (ip: string) => { ok: true } | { ok: false; retryAt: Date };
  /** 분석 이벤트 카운터 (횟수만) */
  events: EventCounter;
  /** 분석 이벤트를 너무 자주 보내는지 (회선마다) */
  eventLimit: (ip: string) => { ok: true } | { ok: false; retryAt: Date };
  /** 방문자 주소가 실려 오는 헤더 (Tunnel 뒤에서: cf-connecting-ip). 없으면 연결한 쪽 주소를 쓴다 */
  clientIpHeader?: string;
  log: LogSink;
  now?: () => Date;
}

export type V1App = OpenAPIHono<AppEnv>;

/** 계약에 들어가는 경로를 등록한다 */
type FullDeps = AppDeps & { now: () => Date };

function registerRoutes(v1: V1App, deps: FullDeps): void {
  v1.openapi(healthRoute, (c) =>
    c.json(
      { status: "ok", promptVersion: deps.promptVersion, time: deps.now().toISOString() },
      200,
    ),
  );
  registerSession(v1, deps);
  registerChat(v1, deps);
  registerEvents(v1, deps);
}

/** 계약 문서(OpenAPI)를 코드에서 만든다. apps/api/openapi.json 과 같아야 한다(테스트) */
export function buildOpenApiDocument(): Record<string, unknown> {
  const v1 = newV1();
  // 문서를 만들 때는 경로만 등록하고 부르지 않는다
  const unused = (): never => {
    throw new Error("계약 문서용");
  };
  registerRoutes(v1, {
    promptVersion: "",
    advice: { prepare: () => Promise.reject(new Error("계약 문서용")), stream: unused },
    sessions: { issue: unused, verify: unused },
    verifyTurnstile: unused,
    usage: { take: unused, close: () => {} },
    issueLimit: unused,
    events: { add: unused, rows: unused, close: () => {} },
    eventLimit: unused,
    log: () => {},
    now: () => new Date(0),
  });
  return v1.getOpenAPIDocument({
    openapi: "3.0.3",
    info: {
      title: "성격 유형 상담 API",
      version: "0.1.0",
      description:
        "웹과 앱이 같이 쓰는 계약. 필드는 더하기만 하고, ID 는 문자열, 시간은 ISO 8601, " +
        "오류는 { error: { code, message } } 한 가지 모양이다.",
    },
    servers: [{ url: API_BASE }],
  }) as unknown as Record<string, unknown>;
}

function newV1(): V1App {
  return new OpenAPIHono<AppEnv>({
    // 입력 검증 실패도 같은 오류 모양으로 돌려준다. 무엇이 틀렸는지는 본문에 적지 않는다(입력이 섞일 수 있다).
    defaultHook: (result, c) => {
      if (!result.success) return c.json(errorBody("invalid_request"), 400);
    },
  });
}

/**
 * @param extend 테스트에서 경로를 더할 때만 쓴다(계약에는 들어가지 않는다)
 */
export function createApp(deps: AppDeps, extend?: (v1: V1App) => void): OpenAPIHono<AppEnv> {
  const full: FullDeps = { now: () => new Date(), ...deps };
  const app = new OpenAPIHono<AppEnv>();

  app.use(requestId);
  app.use(requestLog(full.log, full.now));
  app.use(async (c, next) => {
    await next();
    // 답은 사람마다 · 때마다 다르다. 중간에서 저장하지 않게 한다.
    // 스트림은 중간에서 바꾸지도(압축하지도) 않게 한다: 압축하는 프록시는 조각을 모았다가 한꺼번에 내보낸다
    // (2-7 실측: Next 개발 서버를 거치면 gzip 으로 묶여 답변이 끝난 뒤에야 왔다).
    const streaming = c.res.headers.get("Content-Type")?.startsWith("text/event-stream") ?? false;
    c.header("Cache-Control", streaming ? "no-store, no-transform" : "no-store");
    c.header("X-Content-Type-Options", "nosniff");
  });
  app.use(
    methodNotAllowed({
      app,
      onMethodNotAllowed: (c, methods) => {
        c.get("logFields").errorCode = "method_not_allowed";
        return c.json(errorBody("method_not_allowed"), 405, { Allow: methods.join(", ") });
      },
    }),
  );

  const v1 = newV1();
  registerRoutes(v1, full);
  const document = buildOpenApiDocument();
  v1.get("/openapi.json", (c) => c.json(document));
  extend?.(v1);
  app.route(API_BASE, v1);

  app.notFound((c) => {
    c.get("logFields").errorCode = "not_found";
    return c.json(errorBody("not_found"), 404);
  });

  app.onError((error, c) => {
    const fields = c.get("logFields");
    if (error instanceof ApiError) {
      fields.errorCode = error.code;
      return c.json(errorBody(error.code, error.message, error.extra), error.status);
    }
    if (error instanceof HTTPException) {
      // Hono 가 던진 것(깨진 JSON 등). 설명에는 입력이 섞일 수 있어 정해 둔 문장으로 바꾼다.
      const code = codeForStatus(error.status);
      fields.errorCode = code;
      return c.json(errorBody(code), error.status);
    }
    fields.errorCode = "internal";
    Object.assign(fields, describeError(error));
    return c.json(errorBody("internal"), 500);
  });

  return app;
}
