// 잣대(audit_script.ts)가 정말 잡는지: 깨끗한 화면에 결함을 일부러 넣고, 넣은 것을 하나도 빠짐없이 알리는지 본다.
// 실행: bun run screen selftest  (cwd apps/web)
import { AUDIT_PAGE } from "./audit_script";
import { BASE, launch } from "./cdp";

/** 넣는 결함과, 그 결함을 알리는 줄의 모양 */
const PLANTED: { name: string; html: string; expect: RegExp }[] = [
  { name: "h1 이 둘", html: "<h1>둘째 제목</h1>", expect: /^h1 2개$/ },
  { name: "흐린 글자(대비)", html: '<p style="color:#9DBE9F;font-size:10px">흐리고 작다</p>', expect: /^대비 [\d.]+ "흐리고 작다"$/ },
  { name: "작은 글자", html: "", expect: /^글자 10px "흐리고 작다"$/ },
  { name: "작은 버튼", html: '<button style="width:20px;height:20px">작다</button>', expect: /^누르는 영역 20x20 "작다"$/ },
  { name: "이름 없는 고르기 칸", html: '<label><input type="radio"></label>', expect: /^이름 없음 <label>$/ },
  { name: "작은 고르기 칸", html: "", expect: /^누르는 영역 \d+x\d+ ""$/ },
  { name: "이름 없는 링크", html: '<a href="/" style="display:inline-block;width:60px;height:60px"></a>', expect: /^이름 없음 <a>$/ },
  { name: "alt 없는 그림", html: '<img src="">', expect: /^alt 없음$/ },
  { name: "가로 넘침", html: '<div style="width:900px;height:4px"></div>', expect: /^가로 넘침 \d+ > \d+$/ },
];

const page = await launch();
let failed = 0;
try {
  await page.viewport(390, 844);
  await page.goto(`${BASE}/privacy`);
  const clean = await page.evaluate<string[]>(AUDIT_PAGE);
  if (clean.length) {
    failed += 1;
    console.log(`FAIL 그대로인 화면에서 문제가 나온다 — ${clean.join(" | ")}`);
  } else {
    console.log("OK   그대로인 화면: 문제 0건");
  }
  const html = PLANTED.map((item) => item.html).join("");
  await page.evaluate(`document.querySelector('main').insertAdjacentHTML('beforeend', ${JSON.stringify(html)}); true`);
  const found = await page.evaluate<string[]>(AUDIT_PAGE);
  for (const item of PLANTED) {
    const hit = found.find((line) => item.expect.test(line));
    if (!hit) failed += 1;
    console.log(`${hit ? "OK  " : "FAIL"} ${item.name}${hit ? ` — ${hit}` : " — 잡지 못했다"}`);
  }
  if (failed) console.log(`     잣대가 알린 것: ${found.join(" | ")}`);
} finally {
  await page.close();
}
console.log(`\n넣은 결함 ${PLANTED.length}가지 · 놓친 것 ${failed}개`);
process.exit(failed ? 1 : 0);
