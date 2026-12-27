// 요청 로그에서 상담 사용량을 날짜별로 센다(읽기만 한다). docs/plan/stage3_plan.md 3-7
// 실행: bun apps/api/scripts/log_report.ts --dir <로그 폴더> [--days 7]
//   운영에서는 deploy/usage.sh 가 폴더를 정해 부른다. 로그에는 본문 · 주소 · 기기 id 가 없으므로 여기서 나오는 것도 숫자뿐이다.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { eventDay } from "../src/events";
import { chatLimits } from "../src/limits";

const CHAT_ROUTE = "/api/v1/chat";
const SESSION_ROUTE = "/api/v1/session";

export interface DayUsage {
  /** 상담 요청 전체 */
  chat: number;
  /** 모델이 답한 것 */
  answered: number;
  /** 그 가운데 최대 길이에서 잘린 것 */
  cutShort: number;
  /** 위기 메시지에 고정 안내로 답한 것(모델을 부르지 못했을 때) */
  fallback: number;
  /** 한도에 걸린 것: 어느 한도인지 → 횟수 */
  limited: Record<string, number>;
  /** 제공자 호출 실패: 어떻게 → 횟수 */
  providerFailed: Record<string, number>;
  /** 그 밖의 실패(입력 오류 · 세션 없음 등): 오류 코드 → 횟수 */
  otherErrors: Record<string, number>;
  inputTokens: number;
  outputTokens: number;
  /** 봇 확인 통과 · 실패 */
  sessionOk: number;
  sessionFailed: number;
  /** 실패 가운데 우리 주소에서 푼 토큰이 아니어서 막은 것 */
  sessionWrongHost: number;
}

const emptyDay = (): DayUsage => ({
  chat: 0, answered: 0, cutShort: 0, fallback: 0, limited: {}, providerFailed: {}, otherErrors: {},
  inputTokens: 0, outputTokens: 0, sessionOk: 0, sessionFailed: 0, sessionWrongHost: 0,
});
const bump = (bucket: Record<string, number>, key: string) => {
  bucket[key] = (bucket[key] ?? 0) + 1;
};
const text = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);
const count = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0);

/**
 * 로그 줄들을 한국 시간 날짜별로 모은다. JSON 이 아닌 줄(서버가 뜰 때의 줄 등)과 다른 경로는 건너뛴다.
 * @returns 날짜(YYYY-MM-DD) → 그날의 사용량, 그리고 UTC 날짜별로 모델이 답한 수(전체 상한이 UTC 자정에 바뀐다)
 */
export function summarizeLog(lines: Iterable<string>): { days: Record<string, DayUsage>; answeredByUtcDay: Record<string, number> } {
  const days: Record<string, DayUsage> = {};
  const answeredByUtcDay: Record<string, number> = {};
  for (const line of lines) {
    if (!line.startsWith("{")) continue;
    let entry: Record<string, unknown>;
    try {
      entry = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }
    const time = text(entry.time);
    const at = time ? new Date(time) : undefined;
    if (!at || Number.isNaN(at.getTime()) || entry.method !== "POST") continue;
    const day = (days[eventDay(at)] ??= emptyDay());

    if (entry.route === SESSION_ROUTE) {
      if (entry.status === 200) day.sessionOk += 1;
      else day.sessionFailed += 1;
      if (entry.verifyFailure === "hostname") day.sessionWrongHost += 1;
      continue;
    }
    if (entry.route !== CHAT_ROUTE) continue;

    day.chat += 1;
    const limitScope = text(entry.limitScope);
    const providerFailure = text(entry.providerFailure);
    const providerId = text(entry.providerId);
    if (entry.status === 200 && providerId === "fallback") {
      day.fallback += 1;
      if (limitScope) bump(day.limited, limitScope);
    } else if (entry.status === 200 && providerId && !providerFailure) {
      day.answered += 1;
      if (entry.finishReason === "length") day.cutShort += 1;
      day.inputTokens += count(entry.inputTokens);
      day.outputTokens += count(entry.outputTokens);
      const utcDay = at.toISOString().slice(0, 10);
      answeredByUtcDay[utcDay] = (answeredByUtcDay[utcDay] ?? 0) + 1;
    } else if (limitScope) {
      bump(day.limited, limitScope);
    } else if (providerFailure) {
      bump(day.providerFailed, providerFailure);
    } else {
      bump(day.otherErrors, text(entry.errorCode) ?? `status_${String(entry.status)}`);
    }
  }
  return { days, answeredByUtcDay };
}

function argValue(args: string[], name: string): string | undefined {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
}
const pairs = (bucket: Record<string, number>) =>
  Object.entries(bucket).map(([key, value]) => `${key} ${value}`).join(" · ") || "-";

function main(args: string[]): number {
  const dir = argValue(args, "--dir");
  const days = Number(argValue(args, "--days") ?? "7");
  if (!dir || !Number.isInteger(days) || days < 1 || days > 366) {
    console.error("쓰는 법: log_report.ts --dir <로그 폴더> [--days 7]");
    return 2;
  }
  let files: string[];
  try {
    files = readdirSync(dir).filter((name) => /^api\.log(\.\d{8})?$/.test(name)).sort();
  } catch {
    console.error(`로그 폴더를 읽지 못했습니다: ${dir}`);
    return 1;
  }
  const lines: string[] = [];
  for (const name of files) {
    try {
      lines.push(...readFileSync(join(dir, name), "utf-8").split("\n"));
    } catch {
      console.error(`읽지 못한 파일(건너뜀): ${name}`);
    }
  }

  const now = new Date();
  const { days: byDay, answeredByUtcDay } = summarizeLog(lines);
  const wanted = Array.from({ length: days }, (_, i) => eventDay(new Date(now.getTime() - (days - 1 - i) * 24 * 60 * 60 * 1000)));
  console.log(`상담 사용량 ${wanted[0]} ~ ${wanted.at(-1)} (한국 시간). 요청 로그에서 센 숫자입니다(로그는 정해 둔 날수만 남습니다).`);
  console.log(`${"날짜".padEnd(10)} ${"요청".padStart(5)} ${"답함".padStart(5)} ${"잘림".padStart(4)} ${"토큰(입력/출력)".padStart(16)}  한도에 걸림 / 제공자 실패 / 그 밖`);
  for (const day of wanted) {
    const d = byDay[day] ?? emptyDay();
    const tokens = `${d.inputTokens}/${d.outputTokens}`;
    console.log(
      `${day} ${String(d.chat).padStart(6)} ${String(d.answered).padStart(6)} ${String(d.cutShort).padStart(5)} ${tokens.padStart(19)}  ` +
        `${pairs(d.limited)} / ${pairs(d.providerFailed)} / ${pairs(d.otherErrors)}` +
        (d.fallback ? `  (고정 안내 ${d.fallback})` : ""),
    );
  }
  const session = { ok: 0, failed: 0, wrongHost: 0 };
  for (const day of wanted) {
    session.ok += byDay[day]?.sessionOk ?? 0;
    session.failed += byDay[day]?.sessionFailed ?? 0;
    session.wrongHost += byDay[day]?.sessionWrongHost ?? 0;
  }
  console.log(
    `\n봇 확인: 통과 ${session.ok} · 실패 ${session.failed}` +
      (session.wrongHost ? ` (그 가운데 주소가 맞지 않음 ${session.wrongHost} — 통과가 0이면 운영 값 TURNSTILE_HOSTNAMES 를 본다)` : ""),
  );
  const utcToday = now.toISOString().slice(0, 10);
  console.log(
    `오늘(UTC ${utcToday}, 한국 시간 오전 9시에 바뀜) 모델이 답한 수: ${answeredByUtcDay[utcToday] ?? 0} / 전체 상한 ${chatLimits.usage.globalPerDay}` +
      " — 상한에 닿으면 그날은 '잠시 쉬고 있어요' 안내가 나갑니다. 실제 뉴런 사용량은 Cloudflare 화면에서 봅니다.",
  );
  return 0;
}

if (import.meta.main) process.exit(main(process.argv.slice(2)));
