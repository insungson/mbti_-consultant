// 분석 이벤트 횟수를 표로 찍는다(읽기만 한다). docs/plan/stage3_plan.md 3-4
// 실행: bun apps/api/scripts/events_report.ts [--days 7] [--dir <카운터 폴더>]
//   운영에서는 deploy/events.sh 가 폴더를 정해 부른다. 폴더를 주지 않으면 API_DATA_DIR, 그것도 없으면 개발용 폴더를 본다.
import { join } from "node:path";
import { ANALYTICS_EVENT_NAMES } from "@repo/core/analytics";
import { DEFAULT_DATA_DIR } from "../src/config";
import { eventDay, readEventRows, type EventRow } from "../src/events";

export interface EventSummary {
  /** 이벤트 이름 → 기간 합계 */
  totals: Record<string, number>;
  /** 이벤트 이름 → 속성 값 → 기간 합계 */
  byProps: Record<string, Record<string, number>>;
  /** 검사를 끝낸 수 ÷ 시작한 수. 시작이 없으면 null */
  completionRate: number | null;
}

export function summarize(rows: EventRow[]): EventSummary {
  const totals: Record<string, number> = {};
  const byProps: Record<string, Record<string, number>> = {};
  for (const row of rows) {
    totals[row.event] = (totals[row.event] ?? 0) + row.count;
    const bucket = (byProps[row.event] ??= {});
    bucket[row.props] = (bucket[row.props] ?? 0) + row.count;
  }
  const started = totals.test_start ?? 0;
  return { totals, byProps, completionRate: started > 0 ? (totals.test_complete ?? 0) / started : null };
}

function argValue(args: string[], name: string): string | undefined {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
}

function main(args: string[]): number {
  const days = Number(argValue(args, "--days") ?? "7");
  if (!Number.isInteger(days) || days < 1 || days > 3660) {
    console.error("--days 는 1 이상의 정수여야 합니다");
    return 2;
  }
  const dir = argValue(args, "--dir") ?? process.env.API_DATA_DIR?.trim() ?? DEFAULT_DATA_DIR;
  const today = new Date();
  const toDay = eventDay(today);
  const fromDay = eventDay(new Date(today.getTime() - (days - 1) * 24 * 60 * 60 * 1000));
  const rows = readEventRows(join(dir, "events.sqlite"), fromDay, toDay);
  if (rows === null) {
    console.error(`카운터 파일을 읽지 못했습니다: ${join(dir, "events.sqlite")} (아직 받은 이벤트가 없거나 읽을 권한이 없습니다)`);
    return 1;
  }

  const { totals, byProps, completionRate } = summarize(rows);
  console.log(`분석 이벤트 ${fromDay} ~ ${toDay} (한국 시간, ${days}일). 날짜별 횟수만 있습니다.`);
  if (rows.length === 0) console.log("이 기간에 받은 이벤트가 없습니다.");
  for (const event of [...ANALYTICS_EVENT_NAMES, ...Object.keys(totals).filter((name) => !(ANALYTICS_EVENT_NAMES as string[]).includes(name))]) {
    if (totals[event] === undefined) continue;
    console.log(`\n${event.padEnd(22)} ${String(totals[event]).padStart(8)}`);
    const entries = Object.entries(byProps[event] ?? {}).filter(([props]) => props !== "");
    // 쪽 번호처럼 숫자로 끝나는 값은 숫자 순서로
    entries.sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }));
    for (const [props, count] of entries) console.log(`  ${props.padEnd(40)} ${String(count).padStart(8)}`);
  }
  if (completionRate !== null) {
    console.log(`\n검사를 끝낸 비율(test_complete ÷ test_start): ${(completionRate * 100).toFixed(1)}%`);
  }
  if (args.includes("--daily")) {
    console.log("\n날짜별");
    for (const row of rows) console.log(`  ${row.day}  ${row.event.padEnd(22)} ${row.props.padEnd(40)} ${String(row.count).padStart(8)}`);
  }
  return 0;
}

if (import.meta.main) process.exit(main(process.argv.slice(2)));
