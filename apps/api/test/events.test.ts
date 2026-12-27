// 분석 이벤트 (docs/plan/stage3_plan.md 3-4): 정해진 것만 받고, 횟수만 남기고, 누가 보냈는지 남기지 않는다.
import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { allAnalyticsCounts } from "@repo/core/analytics";
import { createEventCounter, eventDay, readEventRows } from "../src/events";
import { summarize } from "../scripts/events_report";
import { DEVICE, FIXED_NOW, makeApp, postJson } from "./helpers";

const DAY = "2026-12-26"; // FIXED_NOW 의 한국 시간 날짜
const send = (app: ReturnType<typeof makeApp>, body: unknown, ip?: string, headers: Record<string, string> = {}) =>
  app.request("/events", postJson(JSON.stringify(body), headers), ip);

const tmpDirs: string[] = [];
function tmpFile(): string {
  const dir = mkdtempSync(join(tmpdir(), "ptype-events-"));
  tmpDirs.push(dir);
  return join(dir, "events.sqlite");
}
afterEach(() => {
  for (const dir of tmpDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("POST /events", () => {
  test("정해진 이벤트를 받으면 본문 없이 204 를 주고 횟수를 하나 더한다", async () => {
    const app = makeApp();
    const res = await send(app, { event: "test_page_reached", props: { page: 3 } });
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    expect(res.headers.get("cache-control")).toBe("no-store");
    await send(app, { event: "test_page_reached", props: { page: 3 } });
    await send(app, { event: "test_start" });
    expect(app.events.rows(DAY, DAY)).toEqual([
      { day: DAY, event: "test_page_reached", props: "page=3", count: 2 },
      { day: DAY, event: "test_start", props: "", count: 1 },
    ]);
  });

  test("기기 id · 세션 토큰 · 봇 확인 없이 받는다", async () => {
    const app = makeApp();
    expect((await send(app, { event: "crisis_card_shown", props: {} })).status).toBe(204);
    expect(app.turnstileTokens).toEqual([]);
  });

  test("만 14세 미만 화면과 위기 안내 카드가 세어진다(개수만)", async () => {
    const app = makeApp();
    await send(app, { event: "chat_consent", props: { ageGroup: "under14" } });
    await send(app, { event: "crisis_card_shown" });
    await send(app, { event: "crisis_card_shown" });
    expect(app.events.rows(DAY, DAY)).toEqual([
      { day: DAY, event: "chat_consent", props: "ageGroup=under14", count: 1 },
      { day: DAY, event: "crisis_card_shown", props: "", count: 2 },
    ]);
  });

  test("정의에 있는 조합은 모두 받는다", async () => {
    const app = makeApp();
    for (const { event, props } of allAnalyticsCounts()) {
      const body = { event, props: Object.fromEntries(props ? props.split("&").map((pair) => pair.split("=")) : []) };
      expect([event, props, (await send(app, body)).status]).toEqual([event, props, 204]);
    }
    expect(app.events.rows(DAY, DAY)).toHaveLength(allAnalyticsCounts().length);
  });

  test.each([
    ["모르는 이벤트", { event: "page_view" }],
    ["이름 없음", { props: { page: 1 } }],
    ["목록에 없는 값", { event: "test_complete", props: { typeCode: "ZZZZ" } }],
    ["사람이 쓴 글", { event: "chat_message_sent", props: { personaId: "표시-문장-요즘 너무 힘들어요" } }],
    ["남는 속성", { event: "test_start", props: { page: 1 } }],
    ["남는 칸", { event: "test_start", deviceId: DEVICE }],
    ["속성이 빠짐", { event: "share_click" }],
    ["값이 객체", { event: "share_click", props: { method: { a: 1 } } }],
    ["본문이 배열", [{ event: "test_start" }]],
  ])("정해지지 않은 것은 세지 않고 400: %s", async (_label, body) => {
    const app = makeApp();
    const res = await send(app, body);
    expect(res.status).toBe(400);
    const json = (await res.json()) as { error: { code: string; message: string } };
    expect(json.error.code).toBe("invalid_request");
    // 무엇이 틀렸는지 적지 않는다(입력이 섞일 수 있다)
    expect(json.error.message).not.toContain("표시-문장");
    expect(app.events.rows("0000-00-00", "9999-99-99")).toEqual([]);
  });

  test("JSON 이 아니면 받지 않는다(다른 사이트의 폼 · 비콘으로는 셀 수 없다)", async () => {
    const app = makeApp();
    const body = JSON.stringify({ event: "test_start" });
    for (const type of ["text/plain", "application/x-www-form-urlencoded"]) {
      const res = await app.request("/events", { method: "POST", headers: { "Content-Type": type }, body });
      expect([type, res.status]).toEqual([type, 415]);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("invalid_request");
    }
    expect((await app.request("/events", postJson("{깨진"))).status).toBe(400);
    expect(app.events.rows(DAY, DAY)).toEqual([]);
  });

  test("큰 본문은 받지 않는다", async () => {
    const app = makeApp();
    const res = await send(app, { event: "test_start", props: { pad: "가".repeat(3000) } });
    expect(res.status).toBe(400);
  });

  test("GET 으로는 부를 수 없고, 다른 출처를 따로 허용하지 않는다", async () => {
    const app = makeApp();
    expect((await app.request("/events")).status).toBe(405);
    const res = await send(app, { event: "test_start" }, undefined, { Origin: "https://elsewhere.example" });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });

  test("한 회선에서 몰아 보내면 429 이고 세지 않는다. 다른 회선은 그대로 받는다", async () => {
    const app = makeApp({ eventsPerIpPerMinute: 3 });
    for (let i = 0; i < 3; i += 1) expect((await send(app, { event: "test_start" }, "203.0.113.7")).status).toBe(204);
    const blocked = await send(app, { event: "test_start" }, "203.0.113.7");
    expect(blocked.status).toBe(429);
    const json = (await blocked.json()) as { error: { code: string; scope: string; retryAt: string } };
    expect([json.error.code, json.error.scope]).toEqual(["rate_limited", "burst"]);
    expect(json.error.retryAt).toBe(new Date(FIXED_NOW.getTime() + 60_000).toISOString());
    expect((await send(app, { event: "test_start" }, "203.0.113.8")).status).toBe(204);
    expect(app.events.rows(DAY, DAY)).toEqual([{ day: DAY, event: "test_start", props: "", count: 4 }]);
    // 1분 뒤에는 다시 받는다
    app.setNow(new Date(FIXED_NOW.getTime() + 60_000));
    expect((await send(app, { event: "test_start" }, "203.0.113.7")).status).toBe(204);
  });

  test("Tunnel 뒤에서는 설정한 헤더의 주소로 센다", async () => {
    const app = makeApp({ eventsPerIpPerMinute: 1, clientIpHeader: "cf-connecting-ip" });
    expect((await send(app, { event: "test_start" }, "127.0.0.1", { "CF-Connecting-IP": "198.51.100.1" })).status).toBe(204);
    expect((await send(app, { event: "test_start" }, "127.0.0.1", { "CF-Connecting-IP": "198.51.100.2" })).status).toBe(204);
    expect((await send(app, { event: "test_start" }, "127.0.0.1", { "CF-Connecting-IP": "198.51.100.1" })).status).toBe(429);
  });

  test("로그에는 경로 · 상태만 남고 이벤트 이름 · 속성 · 주소는 남지 않는다", async () => {
    const app = makeApp();
    await send(app, { event: "test_complete", props: { typeCode: "INFP" } }, "203.0.113.7", { "X-Device-Id": DEVICE });
    await send(app, { event: "chat_message_sent", props: { personaId: "표시-문장" } }, "203.0.113.7");
    expect(app.lines).toHaveLength(2);
    const entries = app.lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(entries.map((entry) => [entry.route, entry.status])).toEqual([["/api/v1/events", 204], ["/api/v1/events", 400]]);
    expect(Object.keys(entries[0]!).sort()).toEqual(["durationMs", "method", "requestId", "route", "status", "time"]);
    const all = app.lines.join("\n");
    for (const marker of ["INFP", "test_complete", "typeCode", "표시-문장", "203.0.113.7", DEVICE]) expect(all).not.toContain(marker);
  });
});

describe("카운터 파일", () => {
  test("날짜는 한국 시간으로 바뀐다", () => {
    expect(eventDay(new Date("2026-12-26T14:59:59.000Z"))).toBe("2026-12-26");
    expect(eventDay(new Date("2026-12-26T15:00:00.000Z"))).toBe("2026-12-27");
  });

  test("파일에는 날짜 · 이름 · 정해진 값 · 횟수만 있다(보낸 쪽을 가리키는 것이 없다)", async () => {
    const eventsPath = tmpFile();
    const app = makeApp({ eventsPath, clientIpHeader: "cf-connecting-ip" });
    const headers = { "CF-Connecting-IP": "198.51.100.77", "X-Device-Id": DEVICE, "User-Agent": "marker-browser/1.0", Referer: "https://marker-referer.example/" };
    await send(app, { event: "test_complete", props: { typeCode: "INFP" } }, "127.0.0.1", headers);
    await send(app, { event: "chat_message_sent", props: { personaId: "표시-문장" } }, "127.0.0.1", headers);
    app.events.close();

    const dir = join(eventsPath, "..");
    const bytes = Buffer.concat(readdirSync(dir).map((name) => readFileSync(join(dir, name)))).toString("latin1");
    const utf8 = (text: string) => Buffer.from(text, "utf-8").toString("latin1");
    for (const marker of ["198.51.100.77", DEVICE, "marker-browser", "marker-referer", "표시-문장"]) expect(bytes).not.toContain(utf8(marker));
    expect(readEventRows(eventsPath, DAY, DAY)).toEqual([{ day: DAY, event: "test_complete", props: "typeCode=INFP", count: 1 }]);
    // 숫자뿐이라 관리자 그룹이 읽을 수 있게 둔다(그 밖의 사람은 못 읽는다)
    expect(statSync(eventsPath).mode & 0o777).toBe(0o640);
  });

  test("서버를 다시 띄워도 이어서 센다. 날이 바뀌면 다른 줄에 센다", () => {
    const path = tmpFile();
    let now = FIXED_NOW;
    const first = createEventCounter({ path, now: () => now });
    first.add({ event: "test_start", props: "" });
    first.close();
    const second = createEventCounter({ path, now: () => now });
    second.add({ event: "test_start", props: "" });
    now = new Date(FIXED_NOW.getTime() + 24 * 60 * 60 * 1000);
    second.add({ event: "test_start", props: "" });
    expect(second.rows("2026-12-26", "2026-12-27")).toEqual([
      { day: "2026-12-26", event: "test_start", props: "", count: 2 },
      { day: "2026-12-27", event: "test_start", props: "", count: 1 },
    ]);
    expect(second.rows("2026-12-27", "2026-12-27")).toHaveLength(1);
    second.close();
  });

  test("파일이 없으면 읽는 쪽은 null 을 준다(만들지 않는다)", () => {
    const path = join(tmpFile(), "..", "none.sqlite");
    expect(readEventRows(path, DAY, DAY)).toBeNull();
    expect(readdirSync(join(path, ".."))).toEqual([]);
  });
});

describe("보는 명령", () => {
  test("기간의 횟수를 이벤트별로 더하고, 검사 흐름의 비율을 낸다", () => {
    const rows = [
      { day: "2026-12-26", event: "test_start", props: "", count: 10 },
      { day: "2026-12-27", event: "test_start", props: "", count: 10 },
      { day: "2026-12-26", event: "test_page_reached", props: "page=1", count: 20 },
      { day: "2026-12-26", event: "test_page_reached", props: "page=10", count: 8 },
      { day: "2026-12-27", event: "test_complete", props: "typeCode=INFP", count: 3 },
      { day: "2026-12-27", event: "test_complete", props: "typeCode=ESTJ", count: 2 },
      { day: "2026-12-27", event: "share_click", props: "method=copy", count: 1 },
    ];
    const summary = summarize(rows);
    expect(summary.totals).toEqual({ test_start: 20, test_page_reached: 28, test_complete: 5, share_click: 1 });
    expect(summary.byProps.test_complete).toEqual({ "typeCode=INFP": 3, "typeCode=ESTJ": 2 });
    expect(summary.completionRate).toBe(0.25);
    expect(summarize([]).completionRate).toBeNull();
  });
});
