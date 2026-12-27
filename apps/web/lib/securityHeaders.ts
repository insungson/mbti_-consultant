// 모든 응답에 붙이는 보안 머리와 정적 그림의 캐시 시간(stage3_plan.md P11 · 3-3).
// next.config.ts 가 읽으므로 다른 파일을 불러오지 않는다.

/** 봇 확인(Turnstile)의 스크립트와 틀이 오는 곳. 밖에서 받는 것은 이것뿐이다 */
export const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";

/**
 * 콘텐츠 보안 정책(CSP).
 * 화면을 미리 만들어 두므로(정적 생성) 요청마다 값이 바뀌는 nonce 를 쓸 수 없다. 그래서 화면 안의 스크립트
 * ('unsafe-inline')는 허용하고, **어디서 받아 오고 어디로 보내는지**를 묶는다:
 * 스크립트 · 틀은 우리 주소와 Turnstile 뿐, 보내는 곳(connect)과 폼 · 글꼴 · 그림은 우리 주소뿐,
 * 다른 사이트가 우리 화면을 틀 안에 넣지 못한다.
 */
export function contentSecurityPolicy({ dev }: { dev: boolean }): string {
  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    // 개발 서버는 화면을 고쳐 끼울 때 eval 을 쓴다
    ["script-src", ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : []), TURNSTILE_ORIGIN]],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", ["'self'", "data:", "blob:"]],
    ["font-src", ["'self'"]],
    ["connect-src", ["'self'", ...(dev ? ["ws:", "wss:"] : [])]],
    ["frame-src", [TURNSTILE_ORIGIN]],
    ["manifest-src", ["'self'"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
  ];
  return directives.map(([name, values]) => `${name} ${values.join(" ")}`).join("; ");
}

/** 쓰지 않는 기기 기능을 끈다(우리 화면과 그 안의 틀 모두) */
export const PERMISSIONS_POLICY = ["camera", "microphone", "geolocation", "payment", "usb", "bluetooth", "browsing-topics"]
  .map((feature) => `${feature}=()`)
  .join(", ");

export interface Header {
  key: string;
  value: string;
}

export function securityHeaders({ dev, indexable }: { dev: boolean; indexable: boolean }): Header[] {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy({ dev }) },
    // 다른 사이트로 나갈 때 주소 뒤의 값(?starter= 등)은 넘기지 않는다
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    // frame-ancestors 를 모르는 옛 브라우저용
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
    // 일반 공개 전에는 그림 · 파일까지 검색에서 뺀다(화면은 <meta name="robots"> 로도 뺀다)
    ...(indexable ? [] : [{ key: "X-Robots-Tag", value: "noindex, nofollow" }]),
  ];
}

/**
 * public/ 의 그림(캐릭터 · 꽃 · 장면 · 공유 미리보기 · 아이콘). 파일 이름에 내용 표시가 없어 오래 붙잡게 두지 않는다:
 * 하루 동안은 다시 묻지 않고, 그림을 바꾸면 하루 안에 바뀐다.
 */
export const PUBLIC_ASSET_CACHE = "public, max-age=86400";
export const PUBLIC_ASSET_FOLDERS = ["characters", "flowers", "scenes", "og", "icons"];
