// 검색 · 공유 미리보기 · 보안 머리(stage3_plan.md 3-3): 사이트 주소 읽기, robots · sitemap, 미리보기 그림, 머리 값.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { COUNSELORS, TYPE_CODES, flowCopy, getFlower } from "../lib/content";
import { PERMISSIONS_POLICY, PUBLIC_ASSET_FOLDERS, contentSecurityPolicy, securityHeaders } from "../lib/securityHeaders";
import { NO_INDEX, PUBLIC_PATHS, SHARE_IMAGE_SIZE, SITE, robotsFor, sharePreview, sitemapFor, typeShareMeta } from "../lib/site";
import { LOCAL_ORIGIN, readSiteEnv } from "../lib/siteEnv";
import { TURNSTILE_SCRIPT_URL } from "../lib/turnstile";

const WEB = join(import.meta.dir, "..");
const ASSETS = join(WEB, "..", "..", "docs", "design", "assets");
const LIVE = { origin: "https://example.com", indexable: true };
const HIDDEN = { origin: "https://example.com", indexable: false };

function pngSize(path: string): { width: number; height: number } {
  const png = readFileSync(path);
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

describe("사이트 주소 읽기", () => {
  test("값이 없으면 자리 주소를 쓰고 검색에서 뺀다", () => {
    expect(readSiteEnv({})).toEqual({ origin: LOCAL_ORIGIN, indexable: false });
    expect(readSiteEnv({ SITE_URL: "  ", SITE_INDEXING: "" })).toEqual({ origin: LOCAL_ORIGIN, indexable: false });
    // 이 테스트를 돌리는 환경에도 값이 없다
    expect(SITE.indexable).toBe(false);
  });

  test("주소만 있으면 검색에서 뺀 채로 쓴다(막는 쪽이 기본)", () => {
    expect(readSiteEnv({ SITE_URL: "https://example.com" })).toEqual(HIDDEN);
    expect(readSiteEnv({ SITE_URL: "https://example.com/", SITE_INDEXING: "off" })).toEqual(HIDDEN);
  });

  test("SITE_INDEXING=on 이어야 검색에 올린다", () => {
    expect(readSiteEnv({ SITE_URL: "https://example.com", SITE_INDEXING: "on" })).toEqual(LIVE);
  });

  test.each([
    ["주소 없이 검색만 켬", { SITE_INDEXING: "on" }],
    ["on · off 가 아닌 값", { SITE_URL: "https://example.com", SITE_INDEXING: "true" }],
    ["http 주소", { SITE_URL: "http://example.com" }],
    ["경로가 붙은 주소", { SITE_URL: "https://example.com/app" }],
    ["뒤에 값이 붙은 주소", { SITE_URL: "https://example.com/?a=1" }],
    ["계정이 든 주소", { SITE_URL: "https://user:pw@example.com" }],
    ["주소가 아닌 글", { SITE_URL: "example" }],
  ])("잘못된 값이면 멈춘다: %s", (_label, env) => {
    expect(() => readSiteEnv(env)).toThrow();
  });
});

describe("robots · sitemap", () => {
  test("검색에 올리는 화면은 랜딩 · 유형 목록 · 유형 16개뿐이다", () => {
    expect(PUBLIC_PATHS).toHaveLength(18);
    expect(PUBLIC_PATHS).toEqual(["/", "/types", ...TYPE_CODES.map((code) => `/types/${code}`)]);
    const urls = sitemapFor(LIVE).map((entry) => entry.url);
    expect(urls).toHaveLength(18);
    expect(urls[0]).toBe("https://example.com");
    expect(urls).toContain("https://example.com/types/INFP");
    for (const url of urls) expect(url).not.toMatch(/\/(result|chat|test|privacy|api)(\/|$)/);
    for (const { id } of COUNSELORS) expect(urls.join(" ")).not.toContain(id);
  });

  test("일반 공개 전에는 사이트 전체를 막고 sitemap 을 알리지 않는다", () => {
    expect(robotsFor(HIDDEN)).toEqual({ rules: { userAgent: "*", disallow: "/" } });
  });

  test("공개한 뒤에는 화면을 열고 API 만 막는다", () => {
    const robots = robotsFor(LIVE);
    expect(robots.rules).toEqual({ userAgent: "*", allow: "/", disallow: "/api/" });
    expect(robots.sitemap).toBe("https://example.com/sitemap.xml");
  });

  test("검색에서 빼는 화면에 붙이는 값", () => {
    expect(NO_INDEX).toEqual({ index: false });
  });
});

describe("공유 미리보기", () => {
  test("기본 미리보기는 서비스 이름과 기본 그림을 쓰고 대표 주소를 적지 않는다", () => {
    const meta = sharePreview();
    expect(meta.alternates).toBeUndefined();
    expect(meta.openGraph).toMatchObject({ siteName: flowCopy.brand.name, locale: "ko_KR", description: flowCopy.landing.subline });
    expect(meta.openGraph?.images).toEqual([{ ...SHARE_IMAGE_SIZE, url: "/og/default.png", alt: `${flowCopy.brand.name} · ${flowCopy.brand.tagline}` }]);
    expect(meta.twitter).toMatchObject({ card: "summary_large_image" });
  });

  test("경로를 주면 대표 주소가 붙는다", () => {
    expect(sharePreview({ path: "/types" }).alternates).toEqual({ canonical: "/types" });
  });

  test("유형 페이지는 그 유형의 꽃 그림과 이름을 쓴다", () => {
    for (const code of TYPE_CODES) {
      const meta = typeShareMeta(code, "설명");
      expect(String(meta.title)).toContain(getFlower(code).name);
      expect(String(meta.title)).toContain(code);
      expect(meta.alternates).toEqual({ canonical: `/types/${code}` });
      expect(meta.openGraph?.images).toEqual([{ ...SHARE_IMAGE_SIZE, url: `/og/${code}.png`, alt: String(meta.title) }]);
    }
  });

  test("미리보기 그림이 17장 모두 있고 크기가 1200×630 이다", () => {
    for (const name of ["default", ...TYPE_CODES]) {
      const file = join(ASSETS, "og", `${name}.png`);
      expect([name, existsSync(file)]).toEqual([name, true]);
      expect([name, pngSize(file)]).toEqual([name, SHARE_IMAGE_SIZE]);
    }
  });

  test("아이콘이 있다", () => {
    expect(pngSize(join(WEB, "app", "apple-icon.png"))).toEqual({ width: 180, height: 180 });
    expect(pngSize(join(ASSETS, "icons", "icon-192.png"))).toEqual({ width: 192, height: 192 });
    expect(pngSize(join(ASSETS, "icons", "icon-512.png"))).toEqual({ width: 512, height: 512 });
    expect(pngSize(join(ASSETS, "icons", "icon-maskable-512.png"))).toEqual({ width: 512, height: 512 });
    expect(readFileSync(join(WEB, "app", "icon.svg"), "utf-8")).toStartWith("<svg");
    // .ico: 그림 두 장(32 · 48)
    const ico = readFileSync(join(WEB, "app", "favicon.ico"));
    expect([ico.readUInt16LE(2), ico.readUInt16LE(4), ico.readUInt8(6), ico.readUInt8(22)]).toEqual([1, 2, 32, 48]);
  });

  test("미리보기 문구에 상표를 쓰지 않는다", () => {
    const texts = [flowCopy.brand.name, flowCopy.brand.tagline, flowCopy.landing.headline, flowCopy.landing.subline, flowCopy.share.shareTitle];
    for (const text of texts) expect(text).not.toMatch(/mbti/i);
  });
});

describe("보안 머리", () => {
  const csp = contentSecurityPolicy({ dev: false });
  const directive = (name: string) => csp.split("; ").find((part) => part.startsWith(`${name} `))?.split(" ").slice(1) ?? [];

  test("밖에서 받는 스크립트 · 틀은 봇 확인(Turnstile)뿐이다", () => {
    const turnstile = new URL(TURNSTILE_SCRIPT_URL).origin;
    expect(directive("script-src")).toEqual(["'self'", "'unsafe-inline'", turnstile]);
    expect(directive("frame-src")).toEqual([turnstile]);
  });

  test("보내는 곳 · 글꼴 · 폼은 우리 주소뿐이고, 다른 사이트가 틀에 넣지 못한다", () => {
    expect(directive("default-src")).toEqual(["'self'"]);
    expect(directive("connect-src")).toEqual(["'self'"]);
    expect(directive("font-src")).toEqual(["'self'"]);
    expect(directive("form-action")).toEqual(["'self'"]);
    expect(directive("base-uri")).toEqual(["'self'"]);
    expect(directive("object-src")).toEqual(["'none'"]);
    expect(directive("frame-ancestors")).toEqual(["'none'"]);
  });

  test("eval 과 웹소켓은 개발 서버에서만 허용한다", () => {
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toContain("ws:");
    const dev = contentSecurityPolicy({ dev: true });
    expect(dev).toContain("'unsafe-eval'");
    expect(dev).toContain("ws:");
  });

  test("머리 묶음", () => {
    const keys = (indexable: boolean) => securityHeaders({ dev: false, indexable }).map((header) => header.key);
    const base = ["Content-Security-Policy", "Referrer-Policy", "X-Content-Type-Options", "X-Frame-Options", "Permissions-Policy"];
    expect(keys(true)).toEqual(base);
    // 일반 공개 전에는 그림 · 파일까지 검색에서 뺀다
    expect(keys(false)).toEqual([...base, "X-Robots-Tag"]);
    expect(PERMISSIONS_POLICY).toContain("camera=()");
    expect(PERMISSIONS_POLICY).toContain("geolocation=()");
  });

  test("캐시 시간을 주는 폴더는 그림을 옮겨 두는 폴더와 같다", () => {
    for (const folder of PUBLIC_ASSET_FOLDERS) expect([folder, existsSync(join(ASSETS, folder))]).toEqual([folder, true]);
  });
});
