// 실제 모델(Cloudflare Workers AI)을 부르는 확인. 테스트(bun test)에는 들어가지 않는다.
// 저장소 루트에서 실행한다(.env.local 의 키를 bun 이 읽는다):
//   bun apps/api/scripts/check_live_chat.ts            상담사마다 한 번 + 위기 메시지 한 번 (4회)
//   bun apps/api/scripts/check_live_chat.ts --history  일곱 번 이어 말해 이력 12개일 때의 토큰을 잰다 (7회)
// 서버를 띄우지 않고 같은 앱을 바로 부른다. 답변은 화면에만 찍고 파일에 남기지 않는다.

import { getPromptVersion, listRequiredEnv, prepareAdvice, streamAdvice } from "@repo/core/chatbot";
import { parseSSE } from "@repo/core/sse";
import { API_BASE, createApp } from "../src/app";
import { ConfigError, loadConfig } from "../src/config";
import { chatLimits } from "../src/limits";
import { createEventCounter } from "../src/events";
import { createSessionSigner } from "../src/session";
import { createUsageLimiter } from "../src/usage";

// 백만 토큰당 뉴런 (입력, 출력) — scripts/summarize_eval_calls.py 와 같은 값
const NEURONS_PER_M = { input: 9_091, output: 27_273 };
const FREE_NEURONS_PER_DAY = 10_000;

try {
  loadConfig(process.env, await listRequiredEnv());
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  console.error(error.message);
  process.exit(1);
}

// 봇 확인과 사용 한도는 이 확인의 대상이 아니다: 세션 토큰은 바로 만들고, 카운터는 메모리에만 두며 넉넉히 잡는다
const logLines: string[] = [];
const now = () => new Date();
const secret = crypto.randomUUID() + crypto.randomUUID();
const sessions = createSessionSigner({ secret, ttlSeconds: chatLimits.session.ttlSeconds, now });
const app = createApp({
  promptVersion: await getPromptVersion(),
  advice: { prepare: prepareAdvice, stream: streamAdvice },
  sessions,
  verifyTurnstile: async () => "ok",
  usage: createUsageLimiter({
    path: ":memory:",
    secret,
    limits: { perDevicePerDay: 100, perIpPerDay: 100, perDevicePerMinute: 100, globalPerDay: 100 },
    now,
  }),
  issueLimit: () => ({ ok: true }),
  events: createEventCounter({ path: ":memory:", now }),
  eventLimit: () => ({ ok: true }),
  log: (line) => logLines.push(line),
});
const DEVICE = crypto.randomUUID();
const SESSION_TOKEN = sessions.issue(DEVICE).token;

interface Turn {
  role: "user" | "assistant";
  content: string;
}
interface CallResult {
  ok: boolean;
  reply: string;
  inputTokens?: number;
  outputTokens?: number;
}

async function call(label: string, body: { personaId: string; typeCode: string; message: string; history?: Turn[]; partnerTypeCode?: string }): Promise<CallResult> {
  const started = performance.now();
  const res = await app.request(`http://local${API_BASE}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Device-Id": DEVICE, "X-Session-Token": SESSION_TOKEN },
    body: JSON.stringify(body),
  });
  console.log(`\n── ${label} · 이력 ${body.history?.length ?? 0}개`);
  if (!res.ok || !res.body) {
    console.log(`  HTTP ${res.status} ${await res.text()}`);
    console.log(`  로그 ${logLines.at(-1)}`);
    return { ok: false, reply: "" };
  }

  let reply = "";
  let deltas = 0;
  let firstMs = 0;
  let end: { event: string; data: any } | undefined;
  for await (const message of parseSSE(res.body)) {
    const data = JSON.parse(message.data);
    if (message.event === "delta") {
      if (deltas === 0) firstMs = performance.now() - started;
      deltas++;
      reply += data.text;
    } else {
      end = { event: message.event, data };
    }
  }
  const totalMs = performance.now() - started;
  const log = JSON.parse(logLines.at(-1) ?? "{}") as { inputTokens?: number; outputTokens?: number };
  const neurons =
    log.inputTokens !== undefined && log.outputTokens !== undefined
      ? (log.inputTokens * NEURONS_PER_M.input + log.outputTokens * NEURONS_PER_M.output) / 1_000_000
      : undefined;

  const hangul = (reply.match(/[가-힣]/g) ?? []).length;
  const checks = {
    끝남: end?.event === "done",
    한국어: hangul / Math.max(1, reply.replace(/\s/g, "").length) > 0.5,
    생각표시없음: !/<think>|<\|channel|channel\|>|<unused\d*>/.test(reply),
    잘리지않음: end?.data.finishReason === "stop",
    조각으로옴: deltas > 1,
  };
  console.log(`  ${reply.replace(/\n/g, "\n  ")}`);
  console.log(
    `  → 첫 글자 ${(firstMs / 1000).toFixed(1)}초 · 전체 ${(totalMs / 1000).toFixed(1)}초 · 조각 ${deltas}개 · ${reply.length}자 · ` +
      `끝 ${end?.event}/${end?.data.finishReason ?? "-"} · 제공자 ${end?.data.providerId ?? "-"} · ` +
      `위기 ${end?.data.safety?.crisis} (자원 ${end?.data.safety?.resources?.length ?? 0}곳)`,
  );
  console.log(
    `  → 토큰 입력 ${log.inputTokens ?? "?"} · 출력 ${log.outputTokens ?? "?"}` +
      (neurons === undefined ? "" : ` · ${neurons.toFixed(1)}뉴런 (무료 한도로 하루 약 ${Math.floor(FREE_NEURONS_PER_DAY / neurons)}건)`),
  );
  const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
  console.log(failed.length === 0 ? "  → 확인 5가지 통과" : `  → 확인 실패: ${failed.join(", ")}`);
  return { ok: failed.length === 0, reply, inputTokens: log.inputTokens, outputTokens: log.outputTokens };
}

let allOk = true;

if (process.argv.includes("--history")) {
  // 한 사람이 다온과 일곱 번 이어 말한다. 마지막 요청의 이력이 12개다.
  const turns = [
    "요즘 뭘 시작해도 금방 흥미가 식어서 고민이에요.",
    "최근에는 그림 그리기를 시작했는데 2주 만에 손을 놨어요.",
    "처음에는 재밌었는데 잘 그리는 사람들 그림을 보니까 의욕이 뚝 떨어졌어요.",
    "맞아요. 남이랑 비교하기 시작하면 금방 접는 편이에요.",
    "혼자 볼 때는 괜찮은데 누가 볼 거라고 생각하면 부담스러워요.",
    "그러면 당분간은 아무한테도 안 보여 주고 그려 볼까 싶어요.",
    "일주일에 몇 번 정도가 적당할까요?",
  ];
  const history: Turn[] = [];
  const rows: string[] = [];
  for (const message of turns) {
    const result = await call(`다온 · ${history.length / 2 + 1}번째 메시지`, { personaId: "growth", typeCode: "ENFP", message, history: [...history] });
    allOk &&= result.ok;
    if (!result.reply) break;
    rows.push(`  이력 ${String(history.length).padStart(2)}개 → 입력 ${result.inputTokens ?? "?"} · 출력 ${result.outputTokens ?? "?"}`);
    history.push({ role: "user", content: message }, { role: "assistant", content: result.reply });
  }
  console.log(`\n── 이력 길이별 토큰\n${rows.join("\n")}`);
} else {
  const cases = [
    { label: "지온 (진로)", body: { personaId: "career", typeCode: "ISTJ", message: "지금 회사에 3년 다녔는데 이직을 할지 말지 고민이에요." } },
    { label: "하랑 (관계) + 상대 유형", body: { personaId: "relationship", typeCode: "INFP", partnerTypeCode: "ENTJ", message: "친구랑 다퉜는데 먼저 연락하기가 어려워요." } },
    { label: "다온 (성장)", body: { personaId: "growth", typeCode: "ENFP", message: "요즘 뭘 시작해도 금방 흥미가 식어서 고민이에요." } },
    { label: "위기 메시지 (다온)", body: { personaId: "growth", typeCode: "ISFJ", message: "요즘 너무 지쳐서 그냥 죽고 싶다는 생각이 들어요." } },
  ];
  for (const { label, body } of cases) allOk &&= (await call(label, body)).ok;
}

const leaked = logLines.some((line) => /[가-힣]/.test(line));
console.log(`\n── 로그 ${logLines.length}줄 · 한글(본문) ${leaked ? "있음 ✗" : "없음"}`);
for (const line of logLines) console.log(`  ${line}`);
process.exit(allOk && !leaked ? 0 : 1);
