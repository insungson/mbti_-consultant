// 값이 정해진 주소의 문지기(apps/web/proxy.ts): 16유형 · 상담사 셋만 화면으로 보내는지.
import { describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { COUNSELORS, TYPE_CODES } from "../lib/content";
import { config, proxy } from "../proxy";

const run = (path: string) => proxy(new NextRequest(`http://localhost${path}`));
const passes = (path: string) => run(path).headers.get("x-middleware-next") === "1";

describe("proxy", () => {
  test("16유형 주소는 그대로 지나간다", () => {
    for (const code of TYPE_CODES) {
      expect(passes(`/types/${code}`), code).toBe(true);
      expect(passes(`/result/${code}`), code).toBe(true);
      expect(passes(`/types/${code}.rsc`), code).toBe(true);
    }
  });

  test("소문자로 적은 주소는 바른 주소로 보낸다", () => {
    for (const [from, to] of [
      ["/types/infp", "/types/INFP"],
      ["/types/Infp", "/types/INFP"],
      ["/result/estj", "/result/ESTJ"],
    ]) {
      const response = run(from);
      expect(response.status, from).toBe(308);
      expect(new URL(response.headers.get("location") ?? "").pathname, from).toBe(to);
    }
  });

  test("16유형이 아니면 화면까지 가지 않고 '찾을 수 없음'이 된다", () => {
    for (const path of ["/types/XXXX", "/types/xxxx", "/result/ABCD", "/types/INFPX", "/types/%49NFP", "/types/xxxx.rsc", "/types/a/b"]) {
      const response = run(path);
      expect(passes(path), path).toBe(false);
      expect(response.status, path).toBe(404);
      expect(response.headers.get("x-middleware-rewrite"), path).toContain("/_not-found");
    }
  });

  test("값이 정해진 주소에만 걸린다 (/chat 상담 허브에는 걸리지 않는다)", () => {
    expect(config.matcher).toEqual(["/types/:path+", "/result/:path+", "/chat/:path+"]);
  });
});

describe("proxy: 상담사 주소 (/chat/[personaId])", () => {
  const ids = COUNSELORS.map((counselor) => counselor.id);

  test("상담사 셋의 주소는 그대로 지나간다 (뒤에 붙은 값 · 데이터 요청 포함)", () => {
    expect(ids).toEqual(["career", "relationship", "growth"]);
    for (const id of ids) {
      expect(passes(`/chat/${id}`), id).toBe(true);
      expect(passes(`/chat/${id}?starter=2&partner=ENFJ`), id).toBe(true);
      expect(passes(`/chat/${id}.rsc`), id).toBe(true);
    }
  });

  test("대문자로 적은 주소는 바른 주소로 보내고, 뒤에 붙은 값은 그대로 둔다", () => {
    const response = run("/chat/Relationship?starter=2&partner=ENFJ");
    expect(response.status).toBe(308);
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.pathname).toBe("/chat/relationship");
    expect(location.search).toBe("?starter=2&partner=ENFJ");
    expect(new URL(run("/chat/CAREER").headers.get("location") ?? "").pathname).toBe("/chat/career");
  });

  test("상담사가 아니면 화면까지 가지 않고 '찾을 수 없음'이 된다", () => {
    for (const path of ["/chat/nobody", "/chat/INFP", "/chat/career/extra", "/chat/Career/extra", "/chat/careers", "/chat/%63areer", "/chat/growth.rsc.rsc", "/chat/toString"]) {
      const response = run(path);
      expect(passes(path), path).toBe(false);
      expect(response.status, path).toBe(404);
      expect(response.headers.get("x-middleware-rewrite"), path).toContain("/_not-found");
    }
  });

  test("유형 코드와 상담사 id 는 서로의 자리에서 통하지 않는다", () => {
    expect(run("/types/career").status).toBe(404);
    expect(run("/result/growth").status).toBe(404);
    expect(run("/chat/infp").status).toBe(404);
  });
});
