// 분석 이벤트 카운터 (SQLite). "날짜 · 이벤트 이름 · 정해진 속성 값 → 횟수"만 둔다 (stage3_plan.md P7 · 3-4).
// 기기 id · 주소 · 시각 · 순서 · 내용은 여기 들어오지 않는다. 누가 무엇을 이어서 했는지는 이 파일로 알 수 없다.
// 줄의 종류는 정의(@repo/core/analytics)에 적힌 조합뿐이라, 아무리 많이 보내도 하루에 생기는 줄 수가 정해져 있다.

import { Database } from "bun:sqlite";
import { chmodSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { AnalyticsCount } from "@repo/core/analytics";

export interface EventRow {
  /** 한국 시간 날짜 (YYYY-MM-DD) */
  day: string;
  event: string;
  props: string;
  count: number;
}

export interface EventCounter {
  /** 한 번을 더한다 */
  add(entry: AnalyticsCount): void;
  /** 날짜 범위(양 끝 포함)의 줄 */
  rows(fromDay: string, toDay: string): EventRow[];
  close(): void;
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 한국 시간 날짜 */
export function eventDay(at: Date): string {
  return new Date(at.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

const SCHEMA = `CREATE TABLE IF NOT EXISTS events (
  day TEXT NOT NULL,
  event TEXT NOT NULL,
  props TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (day, event, props)
) WITHOUT ROWID`;

const SELECT_ROWS = "SELECT day, event, props, count FROM events WHERE day >= ? AND day <= ? ORDER BY day, event, props";

export function createEventCounter(opts: {
  /** SQLite 파일 경로. ":memory:" 면 메모리에만 둔다(테스트) */
  path: string;
  now: () => Date;
}): EventCounter {
  if (opts.path !== ":memory:") mkdirSync(dirname(opts.path), { recursive: true });
  const db = new Database(opts.path, { create: true, strict: true });
  // 숫자뿐이라 관리자 그룹이 읽어도 된다(보는 명령: deploy/events.sh). 사용 한도 카운터(usage.sqlite)와 달리 한다.
  if (opts.path !== ":memory:") chmodSync(opts.path, 0o640);
  db.run(SCHEMA);
  const increment = db.query<null, [string, string, string]>(
    `INSERT INTO events (day, event, props, count) VALUES (?, ?, ?, 1)
     ON CONFLICT (day, event, props) DO UPDATE SET count = count + 1`,
  );
  const select = db.query<EventRow, [string, string]>(SELECT_ROWS);
  return {
    add: ({ event, props }) => {
      increment.run(eventDay(opts.now()), event, props);
    },
    rows: (fromDay, toDay) => select.all(fromDay, toDay),
    close: () => db.close(),
  };
}

/** 카운터 파일을 읽기만 한다(보는 명령용). 파일이 없으면 null */
export function readEventRows(path: string, fromDay: string, toDay: string): EventRow[] | null {
  let db: Database | undefined;
  try {
    db = new Database(path, { readonly: true, strict: true });
    return db.query<EventRow, [string, string]>(SELECT_ROWS).all(fromDay, toDay);
  } catch {
    // 파일이 없다 · 읽을 권한이 없다 · 아직 표가 없다
    return null;
  } finally {
    db?.close();
  }
}
