// 상담 대화방 점검: 글자 대비 · 누르는 영역 · 이름 · 가로 넘침. API 서버 · 실제 모델을 부르지 않는다(응답을 정해 둔다).
// 실행: bun run screen chat  (cwd apps/web)
import { AUDIT } from "./audit_script";
import { BASE, launch, mockSession, printProblems, SAMPLE_RESULT as RESULT, sampleConsent } from "./cdp";

const page = await launch();
mockSession(page);
const CONSENT = sampleConsent("14plus");
const at = "2026-12-27T01:00:00.000Z";
const THREAD = {
  v: 1,
  partnerTypeCode: "ENFJ",
  messages: [
    { role: "user", content: "연인이 요즘 연락이 뜸해졌어요.", at },
    { role: "assistant", content: "마음이 쓰였겠어요.\n\n언제부터 그렇게 느꼈나요?", at },
    { role: "user", content: "죽고 싶다는 생각이 들어요", at },
    { role: "assistant", content: "지금 많이 힘드시군요. 아래 번호로 바로 연락해 보세요.", at, crisis: true },
  ],
};

let total = 0;
let states = 0;
async function audit(name: string) {
  await page.wait(350);
  const issues = await page.evaluate<string[]>(AUDIT);
  states += 1;
  total += issues.length;
  console.log(`${issues.length ? "FAIL" : "OK  "} ${name}${issues.length ? ` — ${issues.join(" | ")}` : ""}`);
}
const openDialog = (textPart: string) =>
  page.waitFor(`[...document.querySelectorAll('dialog')].some((d) => d.open && d.innerText.includes(${JSON.stringify(textPart)}))`, textPart);
async function send(message: string) {
  await page.type("textarea", message);
  await page.clickText("보내기", "button[type=submit]");
  await page.wait(500);
  await page.waitFor("!document.querySelector('button[type=submit] .sr-only')", "끝남", 20000);
}

try {
  for (const width of [360, 390, 1280]) {
    await page.viewport(width, width === 1280 ? 800 : 844);
    await page.goto(`${BASE}/chat`);
    await page.evaluate(`localStorage.clear(); for (const [k, v] of Object.entries(${JSON.stringify({ "ptype.result": RESULT, "ptype.chatConsent": CONSENT, "ptype.chat.relationship": THREAD })})) localStorage.setItem(k, JSON.stringify(v)); true`);
    await page.goto(`${BASE}/chat/career`);
    await page.waitFor("document.querySelector('textarea')", "대화방", 20000);
    await audit(`${width} 빈 대화(지온)`);
    await page.type("textarea", "가".repeat(501));
    await audit(`${width} 너무 긴 글`);
    await page.type("textarea", "");

    await page.goto(`${BASE}/chat/relationship`);
    await page.waitFor("document.body.innerText.includes('혼자 견디지 않아도 돼요')", "대화 + 카드", 20000);
    await audit(`${width} 대화 + 위기 안내 카드 + 상대 유형(하랑)`);
    await page.evaluate("document.querySelector('[class*=overflow-y-auto]').scrollTop = 0");
    await audit(`${width} 대화의 처음`);

    page.mock("/api/v1/chat", { status: 503, json: { error: { code: "provider_unavailable", message: "x" } } });
    await send("연결 실패 때의 글이에요.");
    await audit(`${width} 연결 실패 + [다시 보내기]`);
    page.mock("/api/v1/chat", { status: 429, json: { error: { code: "rate_limited", message: "x", scope: "global", retryAt: "2026-12-28T00:00:00.000Z" } } });
    await send("한도 때의 글이에요.");
    await audit(`${width} 서비스 전체 한도`);
    page.mock("/api/v1/chat", null);

    await page.clickText("도움받을 곳", "header button");
    await openDialog("지금 이야기를 들어 줄 수 있는 곳");
    await audit(`${width} [도움받을 곳] 창`);
    await page.key("Escape");
    await page.wait(200);
    await page.clickText("", "button[aria-label='상담사 바꾸기']");
    await openDialog("누구와 이야기할까요?");
    await audit(`${width} [상담사 바꾸기] 창`);
    await page.clickText("대화 지우기", "dialog button");
    await openDialog("모두 지울까요");
    await audit(`${width} 지우기 확인 창`);
    await page.clickText("지우기", "dialog[open] button.bg-primary");
    await page.wait(300);
    await page.clickText("상대 유형 알려주기", "button");
    await openDialog("상대 유형 고르기");
    await audit(`${width} 상대 유형 고르기 창`);
    await page.key("Escape");
  }
} finally {
  console.log("");
  total += printProblems(page);
  await page.close();
}
console.log(`화면 상태 ${states}개 · 문제 ${total}건`);
process.exit(total ? 1 : 0);
