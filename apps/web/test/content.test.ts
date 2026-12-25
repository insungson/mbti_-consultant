// 표시용 꽃 파일(data/flowers.json)이 디자인 문서 · SVG · 토큰과 맞는지, 화면 문구가 빠짐없이 있는지.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { TYPE_CODES, fill, flowCopy, flowerSrc, getFlower, getSeason, isTypeCode, type Season } from "../lib/content";

const ROOT = join(import.meta.dir, "..", "..", "..");
const FLOWER_DIR = join(ROOT, "docs", "design", "assets", "flowers");
const SEASON_KO: Record<string, Season> = { 봄: "spring", 여름: "summer", 가을: "autumn", 겨울: "winter" };

describe("data/flowers.json", () => {
  test("16유형이 모두 있고, 계절마다 네 송이다", () => {
    expect(TYPE_CODES.length).toBe(16);
    for (const code of TYPE_CODES) expect(code).toMatch(/^[EI][SN][TF][JP]$/);
    for (const season of Object.values(SEASON_KO)) {
      expect(TYPE_CODES.filter((code) => getFlower(code).season === season).length).toBe(4);
    }
  });

  test("계절은 기질 묶음과 맞는다 (봄 NF · 여름 SP · 가을 NT · 겨울 SJ)", () => {
    const tokens = JSON.parse(readFileSync(join(ROOT, "docs", "design", "tokens.json"), "utf-8")) as {
      season: Record<Season, { name: string; tagline: string; letters: string }>;
    };
    for (const code of TYPE_CODES) {
      const { season } = getFlower(code);
      const [a, b] = tokens.season[season].letters;
      expect(code.includes(a) && code.includes(b), `${code} → ${season}`).toBe(true);
      expect(getSeason(season)).toEqual({ name: tokens.season[season].name, tagline: tokens.season[season].tagline });
    }
  });

  test("꽃 아이콘 SVG 가 유형마다 하나씩 있다", () => {
    const expected = TYPE_CODES.map((code) => `${code}-${getFlower(code).slug}.svg`).sort();
    expect(readdirSync(FLOWER_DIR).filter((f) => f.endsWith(".svg")).sort()).toEqual(expected);
    for (const code of TYPE_CODES) {
      expect(existsSync(join(FLOWER_DIR, flowerSrc(code).replace("/flowers/", "")))).toBe(true);
    }
  });

  test("docs/design/type_naming.md §2 표와 같다", () => {
    const md = readFileSync(join(ROOT, "docs", "design", "type_naming.md"), "utf-8");
    const rows = [...md.matchAll(/^\| ([EI][SN][TF][JP]) \| (.+?) \| (.+?) \| (.+?) \| (.+?) \| .+? \| [A-Z]{4}-([a-z-]+)\.svg \|$/gm)];
    expect(rows.length).toBe(16);
    for (const [, code, name, nameJa, line, season, slug] of rows) {
      expect(getFlower(code)).toEqual({ name, nameJa, slug, season: SEASON_KO[season], line });
    }
  });

  test("16유형 코드가 아니면 오류", () => {
    expect(isTypeCode("INFP")).toBe(true);
    expect(isTypeCode("infp")).toBe(false);
    expect(isTypeCode("toString")).toBe(false);
    expect(() => getFlower("XXXX")).toThrow(/알 수 없는 유형 코드/);
  });
});

describe("화면 문구", () => {
  test("검사 쪽 제목이 쪽 수만큼 있다", () => {
    const questions = JSON.parse(readFileSync(join(ROOT, "data", "questions.json"), "utf-8")) as {
      presentation: { perPage: number; order: string[] };
    };
    const pages = Math.ceil(questions.presentation.order.length / questions.presentation.perPage);
    expect(flowCopy.test.pageTitle.length).toBe(pages);
    expect(new Set(flowCopy.test.pageTitle).size).toBe(pages);
  });

  test("fill — 자리 표시를 채우고, 값이 없는 자리는 그대로 둔다", () => {
    expect(fill(flowCopy.landing.resumeBanner, { answered: 12 })).toBe("지난번에 12문항까지 답했어요.");
    expect(fill(flowCopy.test.progress, { page: 3, totalPages: 10 })).toBe("3 / 10");
    expect(fill("{a} · {b}", { a: "x" })).toBe("x · {b}");
  });
});
