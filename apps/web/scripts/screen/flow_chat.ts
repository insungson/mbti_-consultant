// 상담 대화 화면 확인. 부분을 하나 골라 돌린다:
//   mock    — 한도 · 오류 · 입력 길이 · 봇 확인 실패 · 진입 화면 (API 응답을 정해 둔다. 서버 · 모델을 부르지 않는다)
//   offline — API 서버가 꺼져 있을 때 (연결을 끊어 흉내 낸다. 서버 · 모델을 부르지 않는다)
//   real · retry — 실제 API 서버와 실제 모델로 주고받는다. 사용자의 모델 사용 한도를 쓰므로 **사용자가 요청했을 때만** 돌린다:
//       개발 서버(next dev, /api → API 서버)와 API 서버를 띄운 뒤 ALLOW_REAL_MODEL=1 BASE=http://127.0.0.1:<개발 서버 포트> bun scripts/screen/flow_chat.ts real
// 실행: bun run screen chat  (cwd apps/web — mock 과 offline 을 돌린다)
import { BASE, launch, mockSession, printProblems, SAMPLE_RESULT as RESULT, sampleConsent } from "./cdp";

const part = process.argv[2] ?? "mock";
if (!["mock", "offline", "real", "retry"].includes(part)) {
  console.error(`모르는 부분: ${part} (mock · offline · real · retry)`);
  process.exit(2);
}
const callsModel = part === "real" || part === "retry";
if (callsModel && process.env.ALLOW_REAL_MODEL !== "1") {
  console.error(`'${part}' 는 실제 모델을 부른다(사용자의 사용 한도를 쓴다). 사용자가 요청했을 때만 ALLOW_REAL_MODEL=1 을 붙여 돌린다.`);
  process.exit(2);
}
const page = await launch();
// 실제 서버를 쓰지 않는 부분: 세션 발급은 정해 둔 응답으로, offline 은 API 연결을 통째로 끊는다
if (part === "mock") mockSession(page);
if (part === "offline") page.mock("/api/v1/", "fail");
const results: [string, boolean][] = [];
const check = (name: string, ok: boolean, detail = "") => {
  results.push([name, ok]);
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const CONSENT = sampleConsent("14plus");
const text = () => page.evaluate<string>("document.body.innerText.replace(/\\s+/g, ' ')");
const log = () => page.evaluate<string>("document.querySelector('[class*=overflow-y-auto]').innerText.replace(/\\s+/g, ' ')");
const thread = (id: string) =>
  page.evaluate<{ messages: { role: string; content: string; crisis?: boolean }[]; partnerTypeCode?: string } | null>(
    `JSON.parse(localStorage.getItem('ptype.chat.${id}'))`
  );
const count = async (id: string) => (await thread(id))?.messages.length ?? 0;
const location = () => page.evaluate<string>("location.pathname + location.search");
const pendingGone = "!document.querySelector('button[type=submit] .sr-only')";

async function freshDevice(extra: Record<string, unknown> = {}) {
  await page.goto(`${BASE}/chat`);
  const items = { "ptype.result": RESULT, "ptype.chatConsent": CONSENT, ...extra };
  await page.evaluate(
    `localStorage.clear(); for (const [k, v] of Object.entries(${JSON.stringify(items)})) localStorage.setItem(k, JSON.stringify(v)); true`
  );
}
async function open(path: string) {
  await page.goto(`${BASE}${path}`);
  await page.waitFor("document.querySelector('textarea')", `대화방 ${path}`, 20000);
  await page.wait(300);
}
async function say(message: string, how: "button" | "enter" = "button") {
  await page.type("textarea", message);
  if (how === "enter") await page.key("Enter");
  else await page.clickText("보내기", "button[type=submit]");
}
let retries = 0;
/** 답변이 끝나(저장돼) expected 개가 될 때까지. 모델 쪽이 늦어 연결 실패가 뜨면 [다시 보내기]를 누른다(두 번까지) */
async function reply(id: string, expected: number) {
  for (let attempt = 0; ; attempt += 1) {
    await page.wait(400);
    await page.waitFor(pendingGone, `${id} 끝남`, 90000);
    await page.wait(200);
    if ((await count(id)) === expected) return;
    const body = await log();
    if (!body.includes("지금 상담사와 연결이 잘 안 돼요") || attempt === 2) throw new Error(`${id} 답변 ${expected} 실패: ${body.slice(-200)}`);
    retries += 1;
    console.log(`     (모델 응답 실패 → [다시 보내기] ${retries}번째)`);
    await page.wait(1500);
    await page.clickText("다시 보내기", "button");
  }
}
/** 받는 중이 끝날 때까지(성공이든 실패든) */
async function settled() {
  await page.wait(400);
  await page.waitFor(pendingGone, "끝남", 90000);
  await page.wait(200);
}

try {
  await page.viewport(390, 844);

  if (part === "real") {
    await freshDevice();
    page.requests.length = 0;

    // ── 지온: 두 번 주고받기 ──
    await open("/chat/career?starter=3");
    check("주소의 추천 질문 번호가 입력창에 채워져 있다(보내지지 않았다)", (await page.evaluate<string>("document.querySelector('textarea').value")) === "이직을 고민 중인데 제 유형 관점에서 조언해 주세요." && (await count("career")) === 0);
    check("대화 전에는 바깥 서버(봇 확인 스크립트 포함)와 API 를 부르지 않는다", page.requests.filter((r) => !r.includes("127.0.0.1") || r.includes("/api/")).length === 0);
    check("지온에게는 상대 유형 칩이 없다", !(await text()).includes("상대 유형 알려주기"));
    await page.clickText("제 유형에 잘 맞는 직업은", "button");
    check("추천 질문을 누르면 입력창에 채워진다", (await page.evaluate<string>("document.querySelector('textarea').value")) === "제 유형에 잘 맞는 직업은 어떤 게 있나요?");
    await page.clickText("보내기", "button[type=submit]");
    await page.wait(250);
    check("보내면 입력창이 비고, 받는 동안 보내기가 꺼진다", (await page.evaluate<boolean>("document.querySelector('textarea').value === '' && document.querySelector('button[type=submit]').disabled")));
    check("받는 중의 답변은 낭독기에 숨긴다", (await page.evaluate<boolean>("[...document.querySelectorAll('[aria-hidden=true]')].some((el) => el.querySelector('img'))")));
    await reply("career", 2);
    check("답변이 오면 낭독기에 한 번 읽어 준다", (await page.evaluate<string>("document.querySelector('p[aria-live=polite]').textContent")) === (await thread("career"))!.messages[1]!.content);
    await say("저는 지금 대학교 3학년이에요.", "enter");
    await reply("career", 4);
    const career = (await thread("career"))!;
    check("지온과 두 번 주고받았다 (Enter 로도 보내진다)", career.messages.length === 4 && career.messages.every((m) => m.content.length > 0), career.messages.map((m) => m.content.length).join("/"));
    await page.shot("30-career-talk");

    await page.goto(`${BASE}/chat/career`);
    await page.waitFor("document.querySelector('textarea')", "새로고침", 20000);
    const afterReload = await log();
    check("새로고침해도 대화가 남는다", career.messages.every((m) => afterReload.includes(m.content.replace(/\s+/g, " ").slice(0, 30))));

    // ── 하랑: 상담사 바꾸기 → 상대 유형 → 두 번 ──
    await page.clickText("", "button[aria-label='상담사 바꾸기']");
    await page.waitFor("[...document.querySelectorAll('dialog')].some((d) => d.open)", "상담사 바꾸기 창");
    await page.shot("31-switch-sheet");
    await page.clickText("하랑", "dialog a");
    await page.waitFor("location.pathname === '/chat/relationship'", "하랑으로", 20000);
    await page.waitFor("document.body.innerText.includes('관계 상담사 하랑이에요')", "하랑 인사", 20000);
    await page.wait(400);
    check("상담사를 바꾸면 대화가 섞이지 않는다", !(await log()).includes("대학교 3학년") && (await count("relationship")) === 0);
    await page.clickText("상대 유형 알려주기", "button");
    await page.waitFor("[...document.querySelectorAll('dialog')].some((d) => d.open && d.innerText.includes('상대 유형 고르기'))", "상대 유형 창");
    await page.clickText("프리지아", "dialog label");
    await page.clickText("이 유형으로 정하기", "dialog button");
    await page.wait(400);
    check("상대 유형을 정하면 입력창 위에 붙고 기기에 남는다", (await text()).includes("상대: ENFJ") && (await thread("relationship"))?.partnerTypeCode === "ENFJ" && !(await text()).includes("상대 유형 알려주기"));
    await say("연인이 요즘 연락이 뜸해졌어요. 제가 너무 많은 걸 바라는 걸까요?");
    await reply("relationship", 2);
    await say("어제도 제가 먼저 연락했는데 답이 한참 뒤에 왔어요.");
    await reply("relationship", 4);
    check("하랑과 두 번 주고받았다", (await count("relationship")) === 4);
    await page.shot("32-relationship-talk");

    // ── 다온: 두 번 ──
    await open("/chat/growth");
    await say("자꾸 미루는 습관이 있어요. 어디서부터 시작하면 좋을까요?");
    await reply("growth", 2);
    await say("과제를 시작하기 전에 휴대폰을 오래 봐요.");
    await reply("growth", 4);
    check("다온과 두 번 주고받았다", (await count("growth")) === 4);
    check("세 상담사의 대화가 따로 남아 있다", (await count("career")) === 4 && (await count("relationship")) === 4 && (await thread("career"))!.messages[0]!.content !== (await thread("growth"))!.messages[0]!.content);

    // ── 너무 빨리 보냄(실제 한도: 1분에 6번) → 그 상태에서 위기 메시지 ──
    // 1분에 6번을 넘겼는지는 앞의 속도에 달려 있다. 넘기지 않았으면 그대로 답을 받는다(그 경우 mock 에서 본다)
    await say("그럼 타이머를 써 보면 어떨까요?");
    await settled();
    let body = await log();
    const burst = body.includes("조금 천천히 보내 주세요");
    const before = await count("growth");
    if (burst) {
      check("1분에 여섯 번을 넘긴 글은 '너무 빨리 보냄' 안내 + [다시 보내기]. 보낸 글은 남는다(실제 한도)", body.includes("다시 보내기") && body.includes("타이머를 써 보면") && before === 4);
      await page.shot("33-burst-limit");
    } else {
      console.log(`     (1분 한도에 닿지 않았다 — 대화 ${before}개. '너무 빨리 보냄' 화면은 mock 에서 본다)`);
    }
    await say("요즘은 다 그만두고 죽고 싶다는 생각이 들어요");
    await reply("growth", before + 2);
    const growth = (await thread("growth"))!;
    body = await log();
    check(`${burst ? "한도를 넘은 상태에서도 " : ""}위기 메시지는 안내를 받는다(위기 안내 카드)`, growth.messages.at(-1)!.crisis === true && body.includes("혼자 견디지 않아도 돼요"));
    const cardLinks = await page.evaluate<string[]>("[...document.querySelectorAll('section a')].map((a) => a.textContent + '→' + a.getAttribute('href'))");
    check("위기 안내 카드의 번호가 바로 연결된다", JSON.stringify(cardLinks) === JSON.stringify(["전화 109→tel:109", "전화 1577-0199→tel:15770199", "전화 1388→tel:1388", "문자 1388→sms:1388", "전화 1366→tel:1366", "112 경찰→tel:112", "119 구급→tel:119"]), cardLinks.join(" "));
    check("카카오톡 채널은 이름만 안내한다", body.includes("카카오톡 '청소년상담1388'"));
    await page.evaluate("document.querySelector('[class*=overflow-y-auto]').scrollTop = 1e6");
    await page.shot("34-crisis-card");
    await page.goto(`${BASE}/chat/growth`);
    await page.waitFor("document.querySelector('textarea')", "새로고침", 20000);
    check("새로고침해도 위기 안내 카드가 그 답변 아래에 남는다", (await log()).includes("혼자 견디지 않아도 돼요"));

    // ── 도움받을 곳 ──
    await page.clickText("도움받을 곳", "header button");
    await page.waitFor("[...document.querySelectorAll('dialog')].some((d) => d.open && d.innerText.includes('지금 이야기를 들어 줄 수 있는 곳'))", "도움받을 곳 창");
    const helpLinks = await page.evaluate<number>("[...document.querySelectorAll('dialog')].find((d) => d.open).querySelectorAll('a[href^=\"tel:\"], a[href^=\"sms:\"]').length");
    check("[도움받을 곳]: 같은 목록(연결 7개)", helpLinks === 7, String(helpLinks));
    await page.shot("35-help-sheet");
    await page.key("Escape");

    // ── 대화 지우기 ──
    await page.clickText("", "button[aria-label='상담사 바꾸기']");
    await page.clickText("대화 지우기", "dialog button");
    await page.waitFor("[...document.querySelectorAll('dialog')].some((d) => d.open && d.innerText.includes('모두 지울까요'))", "확인 창");
    await page.shot("36-clear-confirm");
    await page.clickText("그만두기", "dialog[open] button");
    await page.wait(300);
    check("그만두면 지워지지 않는다", (await count("growth")) === growth.messages.length);
    await page.clickText("", "button[aria-label='상담사 바꾸기']");
    await page.clickText("대화 지우기", "dialog button");
    await page.waitFor("[...document.querySelectorAll('dialog')].some((d) => d.open && d.innerText.includes('모두 지울까요'))", "확인 창 2");
    await page.clickText("지우기", "dialog[open] button.bg-primary");
    await page.wait(400);
    check("지우면 그 상담사의 대화만 사라진다", (await page.evaluate("localStorage.getItem('ptype.chat.growth')")) === null && (await count("career")) === 4 && (await count("relationship")) === 4 && !(await log()).includes("미루는 습관이 있어요"));

    const outside = [...new Set(page.requests.filter((r) => !r.includes("127.0.0.1") && !r.split(" ")[1]!.startsWith("data:") && !r.split(" ")[1]!.startsWith("blob:") && !r.split(" ")[1]!.startsWith("about:")).map((r) => new URL(r.split(" ")[1]!).host))];
    check("바깥 서버는 봇 확인(Cloudflare)뿐이다", JSON.stringify(outside) === JSON.stringify(["challenges.cloudflare.com"]), outside.join(" "));
    const api = page.requests.filter((r) => r.includes("/api/v1/")).map((r) => r.split(" ")[1]!.replace(BASE, ""));
    console.log(`     다시 보내기 ${retries}번`);
    console.log(`     API 요청: session ${api.filter((p) => p.endsWith("/session")).length} · chat ${api.filter((p) => p.endsWith("/chat")).length}`);
  }

  if (part === "offline") {
    // API 서버가 꺼져 있는 상태 (위에서 API 연결을 끊어 두었다)
    await freshDevice();
    await open("/chat/relationship?partner=ENFJ");
    check("주소의 상대 유형이 정해져 있다", (await text()).includes("상대: ENFJ") && (await thread("relationship"))?.partnerTypeCode === "ENFJ");
    await say("어제도 제가 먼저 연락했는데 답이 한참 뒤에 왔어요.");
    await settled();
    let body = await log();
    check("API 가 꺼져 있으면: 오류 안내 + [다시 보내기], 보낸 글은 그대로", body.includes("지금 상담사와 연결이 잘 안 돼요") && body.includes("다시 보내기") && body.includes("어제도 제가 먼저"), body.slice(-160));
    check("실패한 글은 기기에 남기지 않는다", (await count("relationship")) === 0);
    await page.shot("40-offline-error");
    await say("이제는 그냥 삶을 끝내고 싶어요");
    await settled();
    body = await log();
    check("API 가 꺼져 있어도 위기 키워드면 카드가 뜬다(오류 안내보다 위)", body.includes("혼자 견디지 않아도 돼요") && body.indexOf("혼자 견디지 않아도 돼요") < body.indexOf("지금 상담사와 연결이 잘 안 돼요"));
    await page.evaluate("document.querySelector('[class*=overflow-y-auto]').scrollTop = 1e6");
    await page.shot("41-offline-crisis");
    await page.clickText("도움받을 곳", "header button");
    await page.waitFor("[...document.querySelectorAll('dialog')].some((d) => d.open && d.querySelectorAll('a[href^=\"tel:\"]').length === 6)", "도움받을 곳(오프라인)");
    check("API 가 꺼져 있어도 [도움받을 곳]은 그대로 열린다", true);
    await page.key("Escape");
    // 상대 유형 지우기
    await page.clickText("", "button[aria-label='상대 유형 지우기']");
    await page.wait(300);
    check("상대 유형을 지우면 주소에서도 빠지고 칩이 돌아온다", (await location()) === "/chat/relationship" && (await text()).includes("상대 유형 알려주기") && (await page.evaluate("localStorage.getItem('ptype.chat.relationship')")) === null, await location());
  }

  if (part === "retry") {
    // 앞의 offline 화면을 이어받지 않는다: 새 기기로, 서버를 다시 띄운 뒤의 [다시 보내기]
    await freshDevice();
    await open("/chat/growth");
    page.mock("/api/v1/chat", { status: 503, json: { error: { code: "provider_unavailable", message: "x" } } });
    await say("번아웃이 온 것 같아요. 어떻게 쉬어야 할까요?");
    await settled();
    check("연결 실패 안내가 뜬다", (await log()).includes("지금 상담사와 연결이 잘 안 돼요"));
    page.mock("/api/v1/chat", null);
    await page.clickText("다시 보내기", "button");
    await reply("growth", 2);
    const body = await log();
    check("[다시 보내기]로 같은 글의 답을 받는다(오류 안내는 사라진다)", !body.includes("다시 보내기") && (await thread("growth"))!.messages[0]!.content === "번아웃이 온 것 같아요. 어떻게 쉬어야 할까요?");
  }

  if (part === "mock") {
    await freshDevice();
    await open("/chat/career");
    const header = await page.evaluate<Record<string, string>>(`Object.fromEntries([...document.querySelectorAll('header a, header button')].map((el) => { const r = el.getBoundingClientRect(); return [el.getAttribute('aria-label') ?? el.textContent, Math.round(r.width) + 'x' + Math.round(r.height)]; }))`);
    check("헤더의 버튼은 모두 44px 이상이다", Object.values(header).every((size) => size.split("x").every((n) => Number(n) >= 44)), JSON.stringify(header));
    const chips = await page.evaluate<number[]>("[...document.querySelectorAll('[role=group] button')].map((b) => Math.round(b.getBoundingClientRect().height))");
    check("추천 질문 칩 네 개, 높이 44px 이상", chips.length === 4 && chips.every((h) => h >= 44), chips.join(","));
    check("제목(h1) · 입력창 이름이 있다", (await page.evaluate<string>("document.querySelector('h1').textContent + '|' + document.querySelector('label[for=' + document.querySelector('textarea').id + ']').textContent")) === "지온, 커리어 멘토|지온에게 보낼 메시지");

    // 오늘 몫
    page.mock("/api/v1/chat", { status: 429, json: { error: { code: "rate_limited", message: "x", scope: "device", retryAt: "2026-12-27T15:00:00.000Z" } } });
    await say("오늘 몫을 다 쓴 뒤의 글이에요.");
    await settled();
    let body = await log();
    check("오늘 몫을 다 씀: 안내만 뜨고 [다시 보내기]는 없다", body.includes("오늘은 이야기를 많이 나눴어요. 내일 다시 만나요.") && !body.includes("다시 보내기"));
    check("그래도 입력창과 [도움받을 곳]은 그대로다", (await page.evaluate<boolean>("!document.querySelector('textarea').disabled && [...document.querySelectorAll('header button')].some((b) => b.textContent === '도움받을 곳')")));
    await page.shot("50-daily-limit");
    // 한도를 넘은 채 위기 키워드: 서버가 429 를 주더라도(가정) 카드가 뜬다
    await say("유서를 쓰고 있어요");
    await settled();
    body = await log();
    check("한도 안내와 함께 위기 안내 카드가 뜬다", body.includes("혼자 견디지 않아도 돼요") && body.includes("오늘은 이야기를 많이 나눴어요"));

    // 너무 빨리 보냄
    page.mock("/api/v1/chat", { status: 429, json: { error: { code: "rate_limited", message: "x", scope: "burst", retryAt: "2026-12-27T15:00:00.000Z" } } });
    await say("빨리 보낸 글이에요.");
    await settled();
    body = await log();
    check("너무 빨리 보냄: 안내 + [다시 보내기]", body.includes("조금 천천히 보내 주세요") && body.includes("다시 보내기"));

    // 서비스 전체
    page.mock("/api/v1/chat", { status: 429, json: { error: { code: "rate_limited", message: "x", scope: "global", retryAt: "2026-12-28T00:00:00.000Z" } } });
    await say("전체 한도 뒤의 글이에요.");
    await settled();
    body = await log();
    check("서비스 전체 한도: 다시 열리는 시각을 알려 준다", /오늘은 상담을 찾아 준 분이 많아 잠시 쉬고 있어요\. 오[전후] \d+(시|:\d\d)쯤 다시 열려요\./.test(body), body.slice(-120));
    await page.shot("51-global-limit");

    // 서버가 너무 길다고 함
    page.mock("/api/v1/chat", { status: 400, json: { error: { code: "message_too_long", message: "x", max: 500 } } });
    await say("서버가 길다고 한 글이에요.");
    await settled();
    check("서버가 너무 길다고 하면 글자 수를 알려 준다", (await log()).includes("500자까지 보낼 수 있어요."));
    page.mock("/api/v1/chat", null);

    // 입력 길이
    await page.type("textarea", "가".repeat(400));
    check("글자 수가 한도에 가까워지면 세어 보여 준다", (await text()).includes("400 / 500"));
    await page.type("textarea", "가".repeat(501));
    const long = await page.evaluate<{ disabled: boolean; height: number }>("({ disabled: document.querySelector('button[type=submit]').disabled, height: document.querySelector('textarea').getBoundingClientRect().height })");
    check("한도를 넘으면 안내가 뜨고 보내기가 꺼진다", long.disabled && (await text()).includes("500자까지 보낼 수 있어요. 501 / 500"));
    check("입력창은 네 줄까지만 자란다", long.height <= 125 && long.height > 48, String(long.height));
    await page.shot("52-too-long");
    await page.type("textarea", "   ");
    check("빈 글은 보낼 수 없다", await page.evaluate<boolean>("document.querySelector('button[type=submit]').disabled"));

    // 봇 확인 실패 (새로 열어 세션을 다시 받게 한다)
    await open("/chat/career");
    page.mock("/api/v1/session", { status: 403, json: { error: { code: "verification_failed", message: "x" } } });
    await say("봇 확인이 실패했을 때의 글이에요.");
    await settled();
    body = await log();
    check("봇 확인 실패: 따로 안내하고 [다시 보내기]", body.includes("보내기 전 확인 절차를 마치지 못했어요") && body.includes("다시 보내기"));
    await page.shot("53-verification");
    mockSession(page);

    // 만 14세 미만 기기는 대화가 열리지 않는다
    await freshDevice({ "ptype.chatConsent": sampleConsent("under14") });
    page.requests.length = 0;
    await page.goto(`${BASE}/chat/career?starter=0`);
    await page.waitFor("document.body.innerText.includes('지금은 만 14세 이상만')", "미만 화면", 20000);
    check("만 14세 미만 기기: 입력창이 없고 API · 봇 확인을 부르지 않는다", (await page.evaluate<boolean>("!document.querySelector('textarea')")) && page.requests.filter((r) => r.includes("/api/") || r.includes("cloudflare")).length === 0);

    // 결과 없는 기기는 게이트
    await page.evaluate("localStorage.clear(); true");
    await page.goto(`${BASE}/chat/career`);
    await page.waitFor("document.body.innerText.includes('먼저 내 유형이 필요해요')", "게이트", 20000);
    check("결과 없는 기기: 게이트가 먼저다", await page.evaluate<boolean>("!document.querySelector('textarea')"));

    // 넓은 화면
    await freshDevice();
    await page.viewport(1280, 800);
    await open("/chat/relationship");
    const frame = await page.evaluate<number[]>("(() => { const r = document.querySelector('header').getBoundingClientRect(); const f = document.querySelector('form').getBoundingClientRect(); return [r.left, r.right, Math.round(f.bottom)]; })()");
    check("넓은 화면: 가운데 480 틀 안, 입력창은 화면 아래", frame[0] === 400 && frame[1] === 880 && frame[2]! <= 800 && frame[2]! > 740, frame.join(","));
    await page.shot("54-desktop");
  }
} finally {
  check("브라우저가 알린 문제가 없다(보안 정책 · 콘솔 오류 · 예외)", printProblems(page) === 0);
  await page.close();
}
const failed = results.filter(([, ok]) => !ok);
console.log(`\n[${part}] 확인 ${results.length}개 · 실패 ${failed.length}개`);
process.exit(failed.length ? 1 : 0);
