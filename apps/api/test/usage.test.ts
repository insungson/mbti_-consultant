// 사용 한도 카운터 (docs/plan/stage2_plan.md 2-3, P8 · P9)
import { afterEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBurstLimiter, createUsageLimiter, normalizeIp, type UsageLimiter, type UsageLimits } from "../src/usage";
import { TEST_SECRET } from "./helpers";

const A = "3f2b8c1e-9d4a-4b7c-8e21-0a1b2c3d4e5f";
const B = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d";
const BIG: UsageLimits = { perDevicePerDay: 1e9, perIpPerDay: 1e9, perDevicePerMinute: 1e9, globalPerDay: 1e9 };

// 한국 시간 2026-12-26 12:00 = UTC 03:00
const NOON_KST = new Date("2026-12-26T03:00:00.000Z");
let current = NOON_KST;
const open: UsageLimiter[] = [];
function limiter(limits: Partial<UsageLimits>, path = ":memory:", secret = TEST_SECRET): UsageLimiter {
  const made = createUsageLimiter({ path, secret, limits: { ...BIG, ...limits }, now: () => current });
  open.push(made);
  return made;
}
afterEach(() => {
  current = NOON_KST;
  for (const made of open.splice(0)) made.close();
});

function takeN(usage: UsageLimiter, n: number, who = { deviceId: A, ip: "203.0.113.7" }) {
  return Array.from({ length: n }, () => usage.take(who));
}

describe("한도", () => {
  test("기기당 하루: 한도까지는 되고 다음은 막힌다. 다른 기기는 된다", () => {
    const usage = limiter({ perDevicePerDay: 3 });
    expect(takeN(usage, 3).every((r) => r.ok)).toBe(true);
    expect(usage.take({ deviceId: A, ip: "203.0.113.7" })).toEqual({
      ok: false,
      scope: "device",
      // 다음 한국 시간 자정
      retryAt: new Date("2026-12-26T15:00:00.000Z"),
    });
    expect(usage.take({ deviceId: B, ip: "203.0.113.7" }).ok).toBe(true);
  });

  test("IP당 하루: 기기를 바꿔도 같은 회선이면 막힌다. 다른 회선은 된다", () => {
    const usage = limiter({ perIpPerDay: 3 });
    for (let i = 0; i < 3; i++) expect(usage.take({ deviceId: crypto.randomUUID(), ip: "203.0.113.7" }).ok).toBe(true);
    expect(usage.take({ deviceId: crypto.randomUUID(), ip: "203.0.113.7" })).toMatchObject({ ok: false, scope: "ip" });
    expect(usage.take({ deviceId: crypto.randomUUID(), ip: "203.0.113.8" }).ok).toBe(true);
  });

  test("전체 하루 상한: 누구든 막히고, 다시 쓸 수 있는 시각은 다음 UTC 자정이다", () => {
    const usage = limiter({ globalPerDay: 2 });
    expect(usage.take({ deviceId: A, ip: "203.0.113.1" }).ok).toBe(true);
    expect(usage.take({ deviceId: B, ip: "203.0.113.2" }).ok).toBe(true);
    expect(usage.take({ deviceId: crypto.randomUUID(), ip: "203.0.113.3" })).toEqual({
      ok: false,
      scope: "global",
      retryAt: new Date("2026-12-27T00:00:00.000Z"),
    });
  });

  test("분당: 1분 안에 한도를 넘으면 막히고, 가장 오래된 것이 1분 지나면 풀린다", () => {
    const usage = limiter({ perDevicePerMinute: 2 });
    expect(usage.take({ deviceId: A, ip: "1.1.1.1" }).ok).toBe(true);
    current = new Date(NOON_KST.getTime() + 20_000);
    expect(usage.take({ deviceId: A, ip: "1.1.1.1" }).ok).toBe(true);
    current = new Date(NOON_KST.getTime() + 40_000);
    expect(usage.take({ deviceId: A, ip: "1.1.1.1" })).toEqual({
      ok: false,
      scope: "burst",
      retryAt: new Date(NOON_KST.getTime() + 60_000),
    });
    expect(usage.take({ deviceId: B, ip: "1.1.1.1" }).ok).toBe(true);
    current = new Date(NOON_KST.getTime() + 60_000);
    expect(usage.take({ deviceId: A, ip: "1.1.1.1" }).ok).toBe(true);
  });

  test("분당 한도에 걸린 요청은 하루 횟수를 깎지 않는다", () => {
    const usage = limiter({ perDevicePerMinute: 1, perDevicePerDay: 2 });
    expect(usage.take({ deviceId: A, ip: "1.1.1.1" }).ok).toBe(true);
    for (let i = 0; i < 5; i++) expect(usage.take({ deviceId: A, ip: "1.1.1.1" })).toMatchObject({ scope: "burst" });
    current = new Date(NOON_KST.getTime() + 61_000);
    expect(usage.take({ deviceId: A, ip: "1.1.1.1" }).ok).toBe(true);
    current = new Date(NOON_KST.getTime() + 122_000);
    expect(usage.take({ deviceId: A, ip: "1.1.1.1" })).toMatchObject({ scope: "device" });
  });

  test("여러 한도에 같이 걸리면 기기 → IP → 전체 → 분당 순으로 알린다", () => {
    const usage = limiter({ perDevicePerDay: 1, perIpPerDay: 1, globalPerDay: 1, perDevicePerMinute: 1 });
    expect(usage.take({ deviceId: A, ip: "1.1.1.1" }).ok).toBe(true);
    expect(usage.take({ deviceId: A, ip: "1.1.1.1" })).toMatchObject({ scope: "device" });
    expect(usage.take({ deviceId: B, ip: "1.1.1.1" })).toMatchObject({ scope: "ip" });
    expect(usage.take({ deviceId: B, ip: "2.2.2.2" })).toMatchObject({ scope: "global" });
  });
});

describe("날짜가 바뀌면 다시 0", () => {
  test("기기 · IP 한도는 한국 시간 자정에 바뀐다", () => {
    const usage = limiter({ perDevicePerDay: 1 });
    current = new Date("2026-12-26T14:59:59.000Z"); // 한국 시간 23:59:59
    expect(usage.take({ deviceId: A, ip: "1.1.1.1" }).ok).toBe(true);
    expect(usage.take({ deviceId: A, ip: "1.1.1.1" })).toMatchObject({ ok: false, retryAt: new Date("2026-12-26T15:00:00.000Z") });
    current = new Date("2026-12-26T15:00:00.000Z"); // 한국 시간 00:00:00
    expect(usage.take({ deviceId: A, ip: "1.1.1.1" }).ok).toBe(true);
    expect(usage.take({ deviceId: A, ip: "1.1.1.1" })).toMatchObject({ ok: false, retryAt: new Date("2026-12-27T15:00:00.000Z") });
  });

  test("전체 상한은 UTC 자정(한국 시간 오전 9시)에 바뀐다", () => {
    const usage = limiter({ globalPerDay: 1 });
    current = new Date("2026-12-26T23:59:59.000Z");
    expect(usage.take({ deviceId: A, ip: "1.1.1.1" }).ok).toBe(true);
    expect(usage.take({ deviceId: B, ip: "2.2.2.2" })).toMatchObject({ scope: "global" });
    current = new Date("2026-12-27T00:00:00.000Z");
    expect(usage.take({ deviceId: B, ip: "2.2.2.2" }).ok).toBe(true);
  });

  test("지난 날짜의 줄은 지운다", () => {
    const dir = mkdtempSync(join(tmpdir(), "usage-"));
    try {
      const path = join(dir, "usage.sqlite");
      const usage = limiter({}, path);
      usage.take({ deviceId: A, ip: "1.1.1.1" });
      const rows = () => {
        const db = new Database(path, { readonly: true });
        const found = db.query("SELECT scope, day FROM usage ORDER BY scope").all() as { scope: string; day: string }[];
        db.close();
        return found;
      };
      expect(rows()).toEqual([
        { scope: "device", day: "2026-12-26" },
        { scope: "global", day: "2026-12-26" },
        { scope: "ip", day: "2026-12-26" },
      ]);
      current = new Date("2026-12-28T03:00:00.000Z");
      usage.take({ deviceId: B, ip: "2.2.2.2" });
      expect(rows().map((r) => r.day)).toEqual(["2026-12-28", "2026-12-28", "2026-12-28"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("되돌리기", () => {
  test("답을 만들지 못한 요청은 횟수에서 빠진다 (기기 · IP · 전체 모두)", () => {
    const usage = limiter({ perDevicePerDay: 2, perIpPerDay: 2, globalPerDay: 2 });
    for (let i = 0; i < 10; i++) {
      const taken = usage.take({ deviceId: A, ip: "1.1.1.1" });
      if (!taken.ok) throw new Error("되돌렸으므로 막히면 안 된다");
      taken.refund();
    }
    expect(takeN(usage, 2, { deviceId: A, ip: "1.1.1.1" }).every((r) => r.ok)).toBe(true);
    expect(usage.take({ deviceId: A, ip: "1.1.1.1" }).ok).toBe(false);
  });

  test("두 번 불러도 한 번만 되돌린다", () => {
    const usage = limiter({ perDevicePerDay: 2 });
    const first = usage.take({ deviceId: A, ip: "1.1.1.1" });
    usage.take({ deviceId: A, ip: "1.1.1.1" });
    if (!first.ok) throw new Error("첫 요청은 되어야 한다");
    first.refund();
    first.refund();
    expect(usage.take({ deviceId: A, ip: "1.1.1.1" }).ok).toBe(true);
    expect(usage.take({ deviceId: A, ip: "1.1.1.1" }).ok).toBe(false);
  });

  test("날짜가 바뀐 뒤에 되돌려도 새 날짜의 횟수는 그대로다", () => {
    const usage = limiter({ perDevicePerDay: 1 });
    current = new Date("2026-12-26T14:59:59.000Z");
    const late = usage.take({ deviceId: A, ip: "1.1.1.1" });
    current = new Date("2026-12-26T15:00:01.000Z");
    expect(usage.take({ deviceId: A, ip: "1.1.1.1" }).ok).toBe(true);
    if (late.ok) late.refund();
    expect(usage.take({ deviceId: A, ip: "1.1.1.1" }).ok).toBe(false);
  });
});

describe("카운터 파일에 남는 것 (P9)", () => {
  test("기기 id · IP 원본이 없고, 파일은 주인만 읽는다", () => {
    const dir = mkdtempSync(join(tmpdir(), "usage-"));
    try {
      const path = join(dir, "sub", "usage.sqlite");
      const usage = limiter({}, path);
      const ips = ["203.0.113.77", "2001:db8:abcd:12:1:2:3:4"];
      for (const ip of ips) usage.take({ deviceId: A, ip });
      usage.close();
      open.length = 0;

      const files = readdirSync(join(dir, "sub"));
      const bytes = files.map((f) => readFileSync(join(dir, "sub", f)).toString("latin1")).join("\n");
      for (const hidden of [A, A.replaceAll("-", ""), "203.0.113.77", "2001:db8:abcd:12", TEST_SECRET]) {
        expect(bytes).not.toContain(hidden);
      }
      expect(statSync(path).mode & 0o777).toBe(0o600);

      const db = new Database(path, { readonly: true });
      const rows = db.query("SELECT scope, key, count FROM usage ORDER BY scope, key").all() as { scope: string; key: string; count: number }[];
      db.close();
      expect(rows.map((r) => r.scope)).toEqual(["device", "global", "ip", "ip"]);
      expect(rows.find((r) => r.scope === "device")).toMatchObject({ count: 2 });
      expect(rows.find((r) => r.scope === "global")).toMatchObject({ key: "all", count: 2 });
      for (const row of rows.filter((r) => r.scope !== "global")) expect(row.key).toMatch(/^[0-9a-f]{32}$/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("같은 기기도 날짜가 바뀌면 다른 값으로 적힌다. 비밀값이 다르면 또 다르다", () => {
    const dir = mkdtempSync(join(tmpdir(), "usage-"));
    const keyOf = (path: string) => {
      const db = new Database(path, { readonly: true });
      const row = db.query("SELECT key FROM usage WHERE scope = 'device'").get() as { key: string };
      db.close();
      return row.key;
    };
    try {
      const day1 = join(dir, "a.sqlite");
      limiter({}, day1).take({ deviceId: A, ip: "1.1.1.1" });
      current = new Date("2026-12-27T03:00:00.000Z");
      const day2 = join(dir, "b.sqlite");
      limiter({}, day2).take({ deviceId: A, ip: "1.1.1.1" });
      const otherSecret = join(dir, "c.sqlite");
      limiter({}, otherSecret, `${TEST_SECRET}-other`).take({ deviceId: A, ip: "1.1.1.1" });
      expect(new Set([keyOf(day1), keyOf(day2), keyOf(otherSecret)]).size).toBe(3);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("서버를 다시 띄워도 하루 횟수는 이어진다 (같은 파일 · 같은 비밀값)", () => {
    const dir = mkdtempSync(join(tmpdir(), "usage-"));
    try {
      const path = join(dir, "usage.sqlite");
      const first = limiter({ perDevicePerDay: 2 }, path);
      first.take({ deviceId: A, ip: "1.1.1.1" });
      first.take({ deviceId: A, ip: "1.1.1.1" });
      first.close();
      open.length = 0;
      expect(limiter({ perDevicePerDay: 2 }, path).take({ deviceId: A, ip: "1.1.1.1" })).toMatchObject({ scope: "device" });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("IP 묶기", () => {
  test.each([
    ["203.0.113.7", "203.0.113.7"],
    [" 203.0.113.7 ", "203.0.113.7"],
    ["::ffff:203.0.113.7", "203.0.113.7"],
    ["2001:db8:abcd:12:1:2:3:4", "2001:db8:abcd:12::/64"],
    ["2001:0db8:abcd:0012:ffff:ffff:ffff:ffff", "2001:db8:abcd:12::/64"],
    ["2001:db8::1", "2001:db8:0:0::/64"],
    ["[2001:db8::1]", "2001:db8:0:0::/64"],
    ["fe80::1%en0", "fe80:0:0:0::/64"],
    ["::1", "0:0:0:0::/64"],
    ["", "unknown"],
    [undefined, "unknown"],
    ["not-an-ip", "unknown"],
    ["1:2:3:4:5:6:7:8:9", "unknown"],
    ["203.0.113.7, 10.0.0.1", "unknown"],
  ])("%p → %s", (raw, expected) => {
    expect(normalizeIp(raw)).toBe(expected);
  });

  test("같은 /64 의 IPv6 주소는 한 회선으로 센다", () => {
    const usage = limiter({ perIpPerDay: 2 });
    expect(usage.take({ deviceId: crypto.randomUUID(), ip: "2001:db8:abcd:12::1" }).ok).toBe(true);
    expect(usage.take({ deviceId: crypto.randomUUID(), ip: "2001:db8:abcd:12:aaaa::2" }).ok).toBe(true);
    expect(usage.take({ deviceId: crypto.randomUUID(), ip: "2001:db8:abcd:12:bbbb::3" })).toMatchObject({ scope: "ip" });
    expect(usage.take({ deviceId: crypto.randomUUID(), ip: "2001:db8:abcd:13::1" }).ok).toBe(true);
  });
});

describe("분당 한도 (세션 발급용)", () => {
  test("1분에 정한 횟수까지", () => {
    let at = NOON_KST;
    const burst = createBurstLimiter({ perMinute: 2, now: () => at });
    expect(burst.take("a")).toEqual({ ok: true });
    expect(burst.take("a")).toEqual({ ok: true });
    expect(burst.take("a")).toEqual({ ok: false, retryAt: new Date(NOON_KST.getTime() + 60_000) });
    expect(burst.take("b")).toEqual({ ok: true });
    at = new Date(NOON_KST.getTime() + 60_000);
    expect(burst.take("a")).toEqual({ ok: true });
  });
});
