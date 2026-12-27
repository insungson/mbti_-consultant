// 사이트 주소와 검색 공개 여부를 빌드 환경변수에서 읽는다(deploy/build.env.example).
// next.config.ts 도 읽으므로 다른 파일을 불러오지 않는다.

export interface SiteEnv {
  /** 대표 주소. 끝에 / 없음 (예: https://example.com) */
  origin: string;
  /** 검색에 올려도 되는가. 일반 공개 전에는 false 다(stage3_plan.md 3-3 · 3-8) */
  indexable: boolean;
}

/** 주소가 없을 때(개발 · 도메인을 정하기 전의 빌드) 쓰는 자리 값. 이때는 검색에 올리지 않는다 */
export const LOCAL_ORIGIN = "http://localhost:3000";

/**
 * - `SITE_URL`: 대표 주소. `https://` 로 시작하고 경로 · 뒤에 붙는 값이 없어야 한다.
 * - `SITE_INDEXING`: `on` 이면 검색을 허용한다. 그 밖의 값(없음 포함)이면 사이트 전체를 검색에서 뺀다.
 *   막는 쪽이 기본이다 — 값을 빠뜨린 빌드가 검색에 올라가지 않게.
 * 잘못된 값이면 throw 한다(빌드가 멈춘다).
 */
export function readSiteEnv(env: Record<string, string | undefined>): SiteEnv {
  const raw = env.SITE_URL?.trim() ?? "";
  const indexing = env.SITE_INDEXING?.trim() ?? "";
  if (indexing !== "" && indexing !== "on" && indexing !== "off") {
    throw new Error("SITE_INDEXING 은 on 또는 off 여야 합니다");
  }
  if (raw === "") {
    if (indexing === "on") throw new Error("SITE_INDEXING=on 이면 SITE_URL 이 있어야 합니다");
    return { origin: LOCAL_ORIGIN, indexable: false };
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("SITE_URL 이 주소가 아닙니다 (예: https://example.com)");
  }
  if (url.protocol !== "https:") throw new Error("SITE_URL 은 https:// 로 시작해야 합니다");
  if (url.pathname !== "/" || url.search !== "" || url.hash !== "" || url.username !== "" || url.password !== "") {
    throw new Error("SITE_URL 에는 경로 · 계정 · 뒤에 붙는 값을 적지 않습니다 (예: https://example.com)");
  }
  return { origin: url.origin, indexable: indexing === "on" };
}
