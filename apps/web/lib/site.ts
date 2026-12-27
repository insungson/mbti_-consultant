// 검색 · 공유 미리보기에 쓰는 값을 만드는 한 곳(stage3_plan.md P12 · 3-3). 서버 쪽에서만 쓴다.
// 문구는 새로 쓰지 않고 data/flow-copy.json · data/flowers.json 의 것을 그대로 쓴다.
import type { Metadata, MetadataRoute } from "next";
import { fill, flowCopy, getFlower, TYPE_CODES } from "./content";
import { readSiteEnv, type SiteEnv } from "./siteEnv";

/** 대표 주소와 검색 공개 여부. 빌드할 때 정해진다 */
export const SITE = readSiteEnv(process.env);

/** 검색에 올리는 화면: 랜딩 · 16유형 목록 · 유형 16개. 그 밖(검사 · 리포트 · 상담)은 올리지 않는다 */
export const PUBLIC_PATHS: string[] = ["/", "/types", ...TYPE_CODES.map((code) => `/types/${code}`)];

/**
 * robots.txt. 일반 공개 전에는 사이트 전체를 막는다. 공개한 뒤에는 화면을 모두 열어 두고 API 만 막는다 —
 * 검사 · 리포트 · 상담 화면은 화면 쪽의 noindex 로 뺀다(robots.txt 로 막으면 검색 로봇이 그 표시를 읽지 못한다).
 */
export function robotsFor(site: SiteEnv): MetadataRoute.Robots {
  if (!site.indexable) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: `${site.origin}/sitemap.xml`,
  };
}

/** sitemap.xml. 검색에 올리는 화면만 적는다 */
export function sitemapFor(site: SiteEnv): MetadataRoute.Sitemap {
  return PUBLIC_PATHS.map((path) => ({ url: `${site.origin}${path === "/" ? "" : path}` }));
}

/** 검색에서 빼는 화면에 붙이는 값 */
export const NO_INDEX: Metadata["robots"] = { index: false };

export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 };
const DEFAULT_SHARE_IMAGE = "/og/default.png";

export const DEFAULT_TITLE = `${flowCopy.brand.name} · ${flowCopy.brand.tagline}`;

interface SharePreview {
  /** 미리보기 제목. 없으면 서비스 이름 · 한 줄 소개 */
  title?: string;
  description?: string;
  /** 대표 주소로 적을 경로. 없으면 대표 주소를 적지 않는다(검색에 올리지 않는 화면) */
  path?: string;
  image?: { url: string; alt: string };
}

/**
 * 공유 미리보기(Open Graph · 카드)와 대표 주소.
 * 화면이 openGraph 를 따로 적으면 화면 틀의 것을 통째로 갈아 끼우므로, 사이트 이름 · 그림까지 여기서 다시 채운다.
 */
export function sharePreview({ title = DEFAULT_TITLE, description = flowCopy.landing.subline, path, image }: SharePreview = {}): Metadata {
  const images = [{ ...SHARE_IMAGE_SIZE, ...(image ?? { url: DEFAULT_SHARE_IMAGE, alt: DEFAULT_TITLE }) }];
  return {
    ...(path ? { alternates: { canonical: path } } : {}),
    openGraph: {
      type: "website",
      siteName: flowCopy.brand.name,
      locale: "ko_KR",
      title,
      description,
      ...(path ? { url: path } : {}),
      images,
    },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

/** 유형 페이지의 제목 · 설명 · 미리보기(그 유형의 꽃 그림) */
export function typeShareMeta(typeCode: string, description: string): Metadata {
  const title = fill(flowCopy.share.shareTitle, { nickname: getFlower(typeCode).name, typeCode });
  return {
    title,
    description,
    ...sharePreview({ title, description, path: `/types/${typeCode}`, image: { url: `/og/${typeCode}.png`, alt: title } }),
  };
}
