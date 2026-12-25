import { createRoute, z } from "@hono/zod-openapi";
import { createApp, type V1App } from "../src/app";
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

/** 실제 앱에 테스트용 경로를 더한 것. 로그는 lines 에 쌓인다 */
export function makeApp(extend?: (v1: V1App) => void) {
  const lines: string[] = [];
  const app = createApp(
    { promptVersion: "9.9.9", log: (line) => lines.push(line), now: () => FIXED_NOW },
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
      extend?.(v1);
    },
  );
  return {
    lines,
    request: (path: string, init?: RequestInit) => app.request(`${BASE}${path}`, init),
    raw: (url: string, init?: RequestInit) => app.request(url, init),
  };
}

export function postJson(body: string, headers: Record<string, string> = {}): RequestInit {
  return { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body };
}
