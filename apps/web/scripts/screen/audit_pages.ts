// 상담 대화방 밖의 모든 화면 점검: 글자 대비 · 누르는 영역 · 이름 · 가로 넘침. 대화방 안은 audit_chat.ts 가 본다.
// 실행: bun run screen audit  (cwd apps/web). 운영 주소에서 볼 때는 BASE=https://… bun scripts/screen/audit_pages.ts
import { AUDIT_PAGE as AUDIT } from "./audit_script";
import { BASE, launch, printProblems, SAMPLE_RESULT as RESULT, sampleConsent as consent } from "./cdp";

const WIDTHS = [360, 390, 768, 1280];
const CODES = ["INTJ", "INTP", "ENTJ", "ENTP", "INFJ", "INFP", "ENFJ", "ENFP", "ISTJ", "ISFJ", "ESTJ", "ESFJ", "ISTP", "ISFP", "ESTP", "ESFP"];

const page = await launch();
let total = 0;
let states = 0;
const failed: string[] = [];
async function audit(name: string) {
  await page.wait(350);
  const issues = await page.evaluate<string[]>(AUDIT);
  states += 1;
  total += issues.length;
  if (issues.length) failed.push(`${name} — ${issues.join(" | ")}`);
  console.log(`${issues.length ? "FAIL" : "OK  "} ${name}${issues.length ? ` — ${issues.join(" | ")}` : ""}`);
}
/** 기기 저장 값을 정해 둔 것으로 바꾼다 (같은 주소의 화면에서) */
async function store(values: Record<string, unknown>) {
  await page.goto(`${BASE}/privacy`);
  await page.evaluate(
    `localStorage.clear(); sessionStorage.clear(); for (const [k, v] of Object.entries(${JSON.stringify(values)})) localStorage.setItem(k, JSON.stringify(v)); true`,
  );
}
async function visit(pathname: string, name: string, ready?: string) {
  await page.goto(`${BASE}${pathname}`);
  if (ready) await page.waitFor(ready, name, 20000);
  await audit(name);
}
const answerAll = `(() => {
  const groups = [...document.querySelectorAll('[role=radiogroup], fieldset')].filter((g) => g.querySelector('input[type=radio]'));
  groups.forEach((g, i) => { const radios = g.querySelectorAll('input[type=radio]'); radios[(i * 3) % radios.length].click(); });
  return groups.length;
})()`;

try {
  for (const width of WIDTHS) {
    const w = `${width}`;
    await page.viewport(width, width >= 768 ? 900 : 844);

    // 처음 온 사람
    await store({});
    await visit("/", `${w} 랜딩(처음)`);
    await visit("/types", `${w} 유형 목록`);
    await visit("/privacy", `${w} 개인정보 안내`);
    await visit("/chat", `${w} 상담 허브(결과 없음)`);
    await visit("/chat/career", `${w} 상담 진입: 유형 게이트`);
    await visit("/no-such-page", `${w} 없는 주소`);
    await visit("/types/XXXX", `${w} 없는 유형`);

    // 검사: 첫 쪽(빈 것 · 다 고른 것) · 둘째 쪽 · 하다 만 뒤 다시 옴
    await visit("/test", `${w} 검사 첫 쪽`, "document.querySelectorAll('input[type=radio]').length > 0");
    await page.evaluate(answerAll);
    await audit(`${w} 검사 첫 쪽(다 고름)`);
    await page.clickText("다음", "button");
    await page.wait(500);
    await audit(`${w} 검사 둘째 쪽`);
    await visit("/", `${w} 랜딩(검사하다 만 상태)`);
    await visit("/test", `${w} 검사에 다시 옴`);

    // 결과가 있는 사람
    await store({ "ptype.result": RESULT });
    await visit("/", `${w} 랜딩(결과 있음)`);
    await visit("/chat", `${w} 상담 허브(결과 있음)`);
    await visit("/chat/career", `${w} 상담 진입: 첫 진입 안내`);
    await visit("/chat/relationship?partner=ENFJ", `${w} 상담 진입: 첫 진입 안내(상대 유형)`);
    await store({ "ptype.result": RESULT, "ptype.chatConsent": consent("under14") });
    await visit("/chat/growth", `${w} 상담 진입: 만 14세 미만`);

    // 유형 화면과 리포트: 좁은 화면 하나에서는 16유형 모두, 나머지 너비는 하나씩
    await store({ "ptype.result": RESULT });
    for (const code of width === 390 ? CODES : ["INFP"]) {
      await visit(`/types/${code}`, `${w} 유형 ${code}`);
      await visit(`/result/${code}`, `${w} 리포트 ${code}${code === "INFP" ? "(내 결과)" : ""}`);
    }
  }
} finally {
  console.log("");
  total += printProblems(page);
  await page.close();
}
console.log(`화면 상태 ${states}개 · 문제 ${total}건`);
for (const line of failed) console.log(`  ${line}`);
process.exit(total ? 1 : 0);
