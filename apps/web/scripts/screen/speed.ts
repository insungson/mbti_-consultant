// 속도 수치: 화면마다 처음 열 때(캐시 없음) 받는 것의 크기 · 개수와 그리는 시각을 잰다. 통과 · 실패가 없는 재기다.
// 실행: bun run screen speed  (cwd apps/web). 운영 주소에서는 BASE=https://… bun scripts/screen/speed.ts
// 빌드본에 바로 잰다 — 사이에 프록시를 두면 압축이 벗겨져 크기가 틀리게 나온다.
// 느린 망 조건은 Lighthouse 의 휴대전화 기준을 따른다: 내려받기 1.6Mbps · 올리기 750kbps · 왕복 150ms · CPU 4배 느리게.
import { BASE, launch, SAMPLE_RESULT as RESULT, sampleConsent } from "./cdp";

const CONSENT = sampleConsent("14plus");
const PAGES: [string, string][] = [
  ["/", "랜딩"],
  ["/test", "검사"],
  ["/result/INFP", "리포트"],
  ["/types", "유형 목록"],
  ["/types/INFP", "유형"],
  ["/chat", "상담 허브"],
  ["/chat/career", "상담 대화방"],
  ["/privacy", "개인정보 안내"],
];

interface Measure {
  doc: number;
  groups: Record<string, { count: number; transfer: number; decoded: number }>;
  outside: string[];
  fcp: number;
  lcp: number;
  dcl: number;
  load: number;
  fontDone: number;
}
const MEASURE = `(async () => {
  const lcp = await new Promise((resolve) => {
    let last = 0;
    new PerformanceObserver((list) => { for (const e of list.getEntries()) last = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    setTimeout(() => resolve(last), 300);
  });
  const nav = performance.getEntriesByType('navigation')[0];
  const groups = {};
  const outside = new Set();
  for (const r of performance.getEntriesByType('resource')) {
    const url = new URL(r.name);
    if (url.origin !== location.origin) { outside.add(url.host); continue; }
    if (url.pathname.startsWith('/api/')) continue;
    const ext = (url.pathname.match(/\\.([a-z0-9]+)$/) || [])[1] || '';
    const kind = ext === 'js' ? 'js' : ext === 'css' ? 'css' : ext === 'woff2' ? 'font' : ['png', 'jpg', 'jpeg', 'webp', 'avif', 'svg', 'ico'].includes(ext) || url.pathname.startsWith('/_next/image') ? 'img' : 'other';
    const g = (groups[kind] ??= { count: 0, transfer: 0, decoded: 0 });
    g.count += 1; g.transfer += r.encodedBodySize; g.decoded += r.decodedBodySize;
  }
  return {
    doc: nav.encodedBodySize, groups, outside: [...outside],
    fcp: (performance.getEntriesByName('first-contentful-paint')[0] || {}).startTime || 0,
    lcp, dcl: nav.domContentLoadedEventEnd, load: nav.loadEventEnd,
    fontDone: Math.max(0, ...performance.getEntriesByType('resource').filter((r) => r.name.endsWith('.woff2')).map((r) => r.responseEnd)),
  };
})()`;

const page = await launch();
const kb = (bytes: number) => (bytes / 1024).toFixed(0);
const ms = (value: number) => `${Math.round(value)}`;
try {
  await page.viewport(390, 844);
  await page.goto(`${BASE}/privacy`);
  await page.evaluate(
    `localStorage.clear(); for (const [k, v] of Object.entries(${JSON.stringify({ "ptype.result": RESULT, "ptype.chatConsent": CONSENT })})) localStorage.setItem(k, JSON.stringify(v)); true`,
  );
  for (const slow of [false, true]) {
    await page.raw("Network.emulateNetworkConditions", slow
      ? { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 }
      : { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await page.raw("Emulation.setCPUThrottlingRate", { rate: slow ? 4 : 1 });
    console.log(`\n== ${slow ? "느린 망 흉내(1.6Mbps · 왕복 150ms · CPU 4배)" : "이 컴퓨터 안(망 지연 없음)"}`);
    console.log("화면 | HTML KB | JS 개수/KB(풀면) | CSS KB | 글꼴 조각/KB | 그림 개수/KB | 합계 KB | FCP ms | LCP ms | load ms | 글꼴 다 받음 ms | 밖");
    for (const [pathname, name] of PAGES) {
      await page.raw("Network.clearBrowserCache");
      await page.goto("about:blank").catch(() => {});
      await page.raw("Page.navigate", { url: `${BASE}${pathname}` });
      await page.wait(300);
      await page.waitFor("document.readyState === 'complete' && location.pathname !== 'blank'", `load ${pathname}`, 90000);
      await page.wait(slow ? 2500 : 1200);
      const m = await page.evaluate<Measure>(MEASURE);
      const g = (kind: string) => m.groups[kind] ?? { count: 0, transfer: 0, decoded: 0 };
      const total = m.doc + Object.values(m.groups).reduce((sum, x) => sum + x.transfer, 0);
      console.log(
        `${name} | ${kb(m.doc)} | ${g("js").count}/${kb(g("js").transfer)}(${kb(g("js").decoded)}) | ${kb(g("css").transfer)} | ${g("font").count}/${kb(g("font").transfer)} | ` +
          `${g("img").count}/${kb(g("img").transfer)} | ${kb(total)} | ${ms(m.fcp)} | ${ms(m.lcp)} | ${ms(m.load)} | ${ms(m.fontDone)} | ${m.outside.join(",") || "-"}`,
      );
    }
  }
} finally {
  await page.raw("Emulation.setCPUThrottlingRate", { rate: 1 }).catch(() => {});
  await page.close();
}
