// 검사 → 리포트 흐름: API 서버 없이 처음부터 끝까지 간다(검사 · 리포트는 API 없이 동작한다).
// 실행: bun run screen flow  (cwd apps/web)
import { BASE, launch, printProblems } from "./cdp";

const page = await launch();
const results: [string, boolean][] = [];
const check = (name: string, ok: boolean, detail = "") => {
  results.push([name, ok]);
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const text = () => page.evaluate<string>("document.body.innerText.replace(/\\s+/g, ' ')");
const path = () => page.evaluate<string>("location.pathname");

try {
  await page.viewport(390, 844);
  await page.goto(`${BASE}/`);
  await page.evaluate("localStorage.clear(); true");
  page.requests.length = 0;
  await page.goto(`${BASE}/`);
  await page.wait(500);
  check("랜딩이 뜬다", (await text()).includes("검사"));
  await page.goto(`${BASE}/test`);
  await page.waitFor("document.querySelectorAll('input[type=radio]').length > 0", "검사 문항", 15000);

  // 열 쪽: 쪽마다 문항 전부에 답하고 다음으로. 답은 문항 순서에 따라 고르게 바꾼다
  let pages = 0;
  let answered = 0;
  for (; pages < 14; pages += 1) {
    const state = await page.evaluate<{ groups: number; done: boolean }>(`(() => {
      const groups = [...document.querySelectorAll('[role=radiogroup], fieldset')].filter((g) => g.querySelector('input[type=radio]'));
      groups.forEach((g, i) => { const radios = g.querySelectorAll('input[type=radio]'); radios[(i * 3 + ${pages}) % radios.length].click(); });
      return { groups: groups.length, done: false };
    })()`);
    answered += state.groups;
    await page.wait(250);
    const next = await page.evaluate<string>(`(() => { const b = [...document.querySelectorAll('button')].find((x) => ['다음', '결과 보기'].includes(x.textContent.trim()) && !x.disabled); if (!b) return ''; const t = b.textContent.trim(); b.click(); return t; })()`);
    await page.wait(450);
    if (next === "결과 보기" || (await path()).startsWith("/result")) break;
    if (next === "") {
      console.log("     (다음 버튼 없음) " + (await text()).slice(0, 160));
      break;
    }
  }
  await page.waitFor("location.pathname.startsWith('/result/')", "리포트로 이동", 20000);
  await page.wait(800);
  const code = (await path()).split("/")[2] ?? "";
  check("60문항에 답하면 리포트로 간다", /^[EI][SN][TF][JP]$/.test(code) && answered >= 60, `${code} · 답한 문항 ${answered} · 쪽 ${pages + 1}`);
  const saved = await page.evaluate<{ typeCode: string; source: string } | null>("JSON.parse(localStorage.getItem('ptype.result'))");
  check("결과가 기기에 저장된다", saved?.typeCode === code && saved?.source === "test", JSON.stringify(saved).slice(0, 90));
  const body = await text();
  check("리포트가 그려진다(성향 스펙트럼 · 상담 카드)", body.includes(code) && (await page.evaluate<number>("document.querySelectorAll('a[href^=\"/chat/\"]').length")) >= 5);
  await page.shot("60-report-after-test");

  await page.goto(`${BASE}/types`);
  await page.wait(500);
  check("유형 목록 16개", (await page.evaluate<number>("document.querySelectorAll('a[href^=\"/types/\"]').length")) === 16);
  await page.goto(`${BASE}/types/ENFJ`);
  await page.wait(500);
  check("공개 유형 페이지", (await text()).includes("ENFJ"));
  await page.goto(`${BASE}/`);
  await page.wait(500);
  check("다시 온 랜딩: 결과 있음 상태", (await page.evaluate<number>("document.querySelectorAll('a[href^=\"/result\"]').length")) >= 1);
  await page.goto(`${BASE}/chat`);
  await page.wait(500);
  check("상담 허브도 API 없이 뜬다", (await page.evaluate<number>("document.querySelectorAll('a[href^=\"/chat/\"]').length")) === 3);

  const api = page.requests.filter((r) => r.includes("/api/"));
  const outside = [...new Set(page.requests.map((r) => r.split(" ")[1]!).filter((u) => u.startsWith("http") && !u.startsWith(BASE)).map((u) => new URL(u).host))];
  const other = api.filter((r) => !r.endsWith("/api/v1/events"));
  check("그동안 부른 API 는 분석 이벤트뿐이다", other.length === 0, other.slice(0, 3).join(" "));
  console.log(`     분석 이벤트 요청 ${api.length}개`);
  check("바깥 서버로 나간 요청이 없다", outside.length === 0, outside.join(" "));
  console.log(`     요청 ${page.requests.length}개`);
} finally {
  check("브라우저가 알린 문제가 없다(보안 정책 · 콘솔 오류 · 예외)", printProblems(page) === 0);
  await page.close();
}
const failed = results.filter(([, ok]) => !ok);
console.log(`\n확인 ${results.length}개 · 실패 ${failed.length}개`);
process.exit(failed.length ? 1 : 0);
