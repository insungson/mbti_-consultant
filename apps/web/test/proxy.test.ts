// 유형 코드 주소의 문지기(apps/web/proxy.ts): 16유형만 화면으로 보내는지.
import { describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { TYPE_CODES } from "../lib/content";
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

  test("유형 코드 주소에만 걸린다", () => {
    expect(config.matcher).toEqual(["/types/:path+", "/result/:path+"]);
  });
});
