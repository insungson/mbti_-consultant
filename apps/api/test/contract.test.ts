// 완료 기준 1: openapi.json 과 실제 응답이 일치 (docs/plan/stage2_plan.md §4)
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getPromptVersion } from "@repo/core/chatbot";
import { API_BASE, buildOpenApiDocument } from "../src/app";
import { HealthSchema } from "../src/routes/health";
import { OPENAPI_PATH, renderOpenApi } from "../scripts/generate_openapi";
import { FIXED_NOW, makeApp } from "./helpers";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("계약 문서", () => {
  test("커밋한 openapi.json 이 코드에서 만든 것과 같다 (다르면 bun run openapi)", () => {
    expect(readFileSync(OPENAPI_PATH, "utf-8")).toBe(renderOpenApi());
  });

  test("GET /openapi.json 이 같은 문서를 준다", async () => {
    const res = await makeApp().request("/openapi.json");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(buildOpenApiDocument());
  });

  test("주소의 앞부분은 /api/v1 이고 테스트용 경로는 계약에 없다", () => {
    const doc = buildOpenApiDocument() as { servers: { url: string }[]; paths: Record<string, unknown> };
    expect(doc.servers).toEqual([{ url: API_BASE }]);
    expect(Object.keys(doc.paths)).toEqual(["/health", "/session", "/chat", "/events"]);
  });

  test("계약에 적힌 GET 경로는 모두 적힌 상태 · 형식으로 답한다", async () => {
    const doc = buildOpenApiDocument() as {
      paths: Record<string, { get?: { responses: Record<string, { content?: Record<string, unknown> }> } }>;
    };
    const { request } = makeApp();
    for (const [path, item] of Object.entries(doc.paths)) {
      if (!item.get || path.includes("{")) continue;
      const res = await request(path);
      const documented = item.get.responses[String(res.status)];
      expect(documented).toBeDefined();
      const type = res.headers.get("content-type")?.split(";")[0] ?? "";
      expect(Object.keys(documented?.content ?? {})).toContain(type);
    }
  });
});

describe("GET /health", () => {
  test("응답이 스키마와 정확히 같다", async () => {
    const res = await makeApp().request("/health");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(HealthSchema.strict().parse(body)).toEqual({
      status: "ok",
      promptVersion: "9.9.9",
      time: FIXED_NOW.toISOString(),
    });
  });

  test("저장하지 않게 하고 요청 id 를 돌려준다", async () => {
    const res = await makeApp().request("/health", { headers: { "X-Request-Id": "client-chosen" } });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-request-id")).toMatch(UUID);
  });

  test("다른 출처에서 부르는 것을 따로 허용하지 않는다", async () => {
    const res = await makeApp().request("/health", { headers: { Origin: "https://elsewhere.example" } });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("프롬프트 버전", () => {
  test("data/chatbot-prompts.json 의 _meta.version 을 읽는다", async () => {
    const file = JSON.parse(
      readFileSync(join(import.meta.dir, "..", "..", "..", "data", "chatbot-prompts.json"), "utf-8"),
    ) as { _meta: { version: string } };
    expect(await getPromptVersion()).toBe(file._meta.version);
    expect(file._meta.version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
