// 사용 한도 카운터 (SQLite). 키는 하루마다 바뀌는 값으로 해시한 기기 id · IP + 날짜이고 값은 횟수뿐이다.
// 메시지 · 기기 id · IP 원본은 여기 들어오지 않는다 (docs/plan/stage2_plan.md P8 · P9).

import { Database } from "bun:sqlite";
import { createHmac } from "node:crypto";
import { chmodSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export type LimitScope = "device" | "ip" | "global" | "burst";

export interface UsageLimits {
  perDevicePerDay: number;
  perIpPerDay: number;
  perDevicePerMinute: number;
  globalPerDay: number;
}

export type TakeResult =
  /** 한 번을 셌다. 답을 만들지 못했으면 refund() 로 되돌린다(한 번만 듣는다) */
  | { ok: true; refund(): void }
  | { ok: false; scope: LimitScope; retryAt: Date };

export interface UsageLimiter {
  /** 한도를 확인하고 한 번을 센다. 확인과 세기가 한 묶음이라 동시에 보내도 한도를 넘지 못한다 */
  take(who: { deviceId: string; ip: string }): TakeResult;
  close(): void;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
/** 기기 · IP 한도의 하루는 한국 시간 자정에 바뀐다(문구가 "내일 다시 만나요"다) */
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

interface Window {
  /** 날짜 (YYYY-MM-DD) */
  day: string;
  /** 이 날이 끝나는 시각 */
  endsAt: number;
}

function windowAt(nowMs: number, offsetMs: number): Window {
  const shifted = nowMs + offsetMs;
  const start = Math.floor(shifted / DAY_MS) * DAY_MS;
  return { day: new Date(start).toISOString().slice(0, 10), endsAt: start + DAY_MS - offsetMs };
}

/**
 * IP 를 세는 단위로 맞춘다. IPv6 는 한 회선이 주소를 많이 받으므로 앞 64비트(/64)로 묶는다.
 * 읽지 못하면 모두 한 묶음("unknown")으로 센다(안전한 쪽).
 */
export function normalizeIp(raw: string | undefined): string {
  const ip = (raw ?? "").trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return ip;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(ip);
  if (mapped) return mapped[1]!;
  if (!/^[0-9a-f:]+$/.test(ip) || !ip.includes(":")) return "unknown";
  const [head, tail] = ip.split("::") as [string, string | undefined];
  const headParts = head ? head.split(":") : [];
  const tailParts = tail ? tail.split(":") : [];
  if (tail === undefined && headParts.length !== 8) return "unknown";
  if (headParts.length + tailParts.length > 8) return "unknown";
  const full = [...headParts, ...Array<string>(8 - headParts.length - tailParts.length).fill("0"), ...tailParts];
  return `${full.slice(0, 4).map((part) => part.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

export function createUsageLimiter(opts: {
  /** SQLite 파일 경로. ":memory:" 면 메모리에만 둔다(테스트) */
  path: string;
  /** 해시에 섞는 서버 비밀값. 이 값 없이는 카운터 파일만으로 기기 · IP 를 되짚을 수 없다 */
  secret: string;
  limits: UsageLimits;
  now: () => Date;
}): UsageLimiter {
  const { limits } = opts;
  if (opts.path !== ":memory:") mkdirSync(dirname(opts.path), { recursive: true });
  const db = new Database(opts.path, { create: true, strict: true });
  if (opts.path !== ":memory:") chmodSync(opts.path, 0o600);
  db.run(`CREATE TABLE IF NOT EXISTS usage (
    scope TEXT NOT NULL,
    key TEXT NOT NULL,
    day TEXT NOT NULL,
    count INTEGER NOT NULL,
    ends_at INTEGER NOT NULL,
    PRIMARY KEY (scope, key, day)
  ) WITHOUT ROWID`);

  const selectCount = db.query<{ count: number }, [string, string, string]>(
    "SELECT count FROM usage WHERE scope = ? AND key = ? AND day = ?",
  );
  const increment = db.query<null, [string, string, string, number]>(
    `INSERT INTO usage (scope, key, day, count, ends_at) VALUES (?, ?, ?, 1, ?)
     ON CONFLICT (scope, key, day) DO UPDATE SET count = count + 1`,
  );
  const decrement = db.query<null, [string, string, string]>(
    "UPDATE usage SET count = count - 1 WHERE scope = ? AND key = ? AND day = ? AND count > 0",
  );
  const deleteExpired = db.query<null, [number]>("DELETE FROM usage WHERE ends_at <= ?");

  /** 날짜마다 다른 키로 해시한다: 날이 바뀌면 같은 기기 · IP 도 다른 값이 되어 이전 기록과 이어지지 않는다 */
  const hash = (scope: string, day: string, value: string): string => {
    const dayKey = createHmac("sha256", opts.secret).update(`usage:${day}`).digest();
    return createHmac("sha256", dayKey).update(`${scope}:${value}`).digest("hex").slice(0, 32);
  };
  const countOf = (scope: string, key: string, day: string) => selectCount.get(scope, key, day)?.count ?? 0;

  /** 분당 한도는 메모리에만 둔다(해시한 기기 → 최근 1분의 시각들). 서버를 다시 띄우면 비워진다 */
  const recent = new Map<string, number[]>();
  let lastSweep = 0;

  const takeTx = db.transaction((deviceId: string, ip: string): TakeResult => {
    const nowMs = opts.now().getTime();
    if (nowMs - lastSweep >= MINUTE_MS) {
      lastSweep = nowMs;
      deleteExpired.run(nowMs);
      for (const [key, times] of recent) {
        if (times.every((t) => nowMs - t >= MINUTE_MS)) recent.delete(key);
      }
    }

    const local = windowAt(nowMs, KST_OFFSET_MS);
    // 전체 상한은 제공자의 무료 한도가 다시 차는 시각(UTC 자정)에 맞춘다
    const utc = windowAt(nowMs, 0);
    const rows = [
      { scope: "device" as const, key: hash("device", local.day, deviceId), window: local, limit: limits.perDevicePerDay },
      { scope: "ip" as const, key: hash("ip", local.day, ip), window: local, limit: limits.perIpPerDay },
      { scope: "global" as const, key: "all", window: utc, limit: limits.globalPerDay },
    ];
    for (const row of rows) {
      if (countOf(row.scope, row.key, row.window.day) >= row.limit) {
        return { ok: false, scope: row.scope, retryAt: new Date(row.window.endsAt) };
      }
    }

    const burstKey = rows[0]!.key;
    const times = (recent.get(burstKey) ?? []).filter((t) => nowMs - t < MINUTE_MS);
    if (times.length >= limits.perDevicePerMinute) {
      recent.set(burstKey, times);
      return { ok: false, scope: "burst", retryAt: new Date(times[0]! + MINUTE_MS) };
    }
    times.push(nowMs);
    recent.set(burstKey, times);

    for (const row of rows) increment.run(row.scope, row.key, row.window.day, row.window.endsAt);

    let refunded = false;
    return {
      ok: true,
      // 분당 기록은 되돌리지 않는다: 실패가 이어질 때 다시 보내기가 몰리지 않게 한다
      refund: () => {
        if (refunded) return;
        refunded = true;
        db.transaction(() => {
          for (const row of rows) decrement.run(row.scope, row.key, row.window.day);
        })();
      },
    };
  });

  return {
    take: ({ deviceId, ip }) => takeTx(deviceId, normalizeIp(ip)),
    close: () => db.close(),
  };
}

/** 메모리에만 두는 분당 한도 (세션 발급용). 키는 호출하는 쪽이 해시해서 넘긴다 */
export function createBurstLimiter(opts: { perMinute: number; now: () => Date }) {
  const recent = new Map<string, number[]>();
  return {
    take(key: string): { ok: true } | { ok: false; retryAt: Date } {
      const nowMs = opts.now().getTime();
      if (recent.size > 10_000) {
        for (const [k, times] of recent) if (times.every((t) => nowMs - t >= MINUTE_MS)) recent.delete(k);
      }
      const times = (recent.get(key) ?? []).filter((t) => nowMs - t < MINUTE_MS);
      recent.set(key, times);
      if (times.length >= opts.perMinute) return { ok: false, retryAt: new Date(times[0]! + MINUTE_MS) };
      times.push(nowMs);
      return { ok: true };
    },
  };
}
