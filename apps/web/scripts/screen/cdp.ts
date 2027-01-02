// 화면 확인용: 머리 없는 Chrome 을 원격 디버깅(CDP)으로 몬다. puppeteer · playwright 없이 쓴다.
// 스크린샷 · 브라우저 프로필은 저장소에 올리지 않는 apps/web/.capture 에 둔다.
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const CHROME = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = Number(process.env.CDP_PORT ?? 9333);
/** 찍은 것 · 로그 · 브라우저 프로필을 두는 곳 (gitignore) */
export const WORK_DIR = join(import.meta.dir, "..", "..", ".capture");
export const SHOTS = join(WORK_DIR, "shots");

/** 정해 둔 응답. "fail" 은 서버가 꺼져 있는 것처럼 연결을 끊는다 */
export type MockResponse = { status: number; json: unknown } | "fail";

export interface Page {
  goto(url: string): Promise<void>;
  evaluate<T = unknown>(expression: string): Promise<T>;
  shot(name: string, full?: boolean): Promise<void>;
  viewport(width: number, height: number): Promise<void>;
  wait(ms: number): Promise<void>;
  waitFor(expression: string, label?: string, timeoutMs?: number): Promise<void>;
  /** 입력창에 글을 넣는다 (React 가 알아채도록) */
  type(selector: string, text: string): Promise<void>;
  /** 주소가 맞는 API 요청에 정해 둔 응답을 준다. null 이면 그만둔다 */
  mock(urlPart: string, response: MockResponse | null): void;
  clickText(text: string, selector?: string): Promise<void>;
  key(key: string): Promise<void>;
  /** CDP 명령을 그대로 보낸다 (캐시 비우기 · 느린 망 흉내 등) */
  raw<T = unknown>(method: string, params?: object): Promise<T>;
  requests: string[];
  /** 브라우저가 알린 문제: 보안 정책(CSP)에 막힌 것, 콘솔 오류, 잡히지 않은 예외 */
  problems: string[];
  close(): Promise<void>;
}

interface CdpMessage {
  id?: number;
  method?: string;
  error?: unknown;
  result?: unknown;
  params?: unknown;
}
interface Waiter {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

async function debugTargets(): Promise<{ type: string; webSocketDebuggerUrl: string }[] | null> {
  try {
    return (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
  } catch {
    return null;
  }
}

export async function launch(): Promise<Page> {
  // 다른 확인이 같은 포트로 돌고 있으면 그 브라우저에 붙어 버린다 — 붙지 않고 멈춘다
  if (await debugTargets()) throw new Error(`디버깅 포트 ${PORT} 이 이미 쓰이고 있다 (다른 화면 확인이 도는 중인지 본다. CDP_PORT 로 바꿀 수 있다)`);
  mkdirSync(SHOTS, { recursive: true });
  const chrome = Bun.spawn(
    [
      CHROME,
      "--headless=new",
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${join(WORK_DIR, "chrome-profile-cdp")}`,
      "--hide-scrollbars",
      "--no-first-run",
      "--disable-extensions",
      "about:blank",
    ],
    { stdout: "ignore", stderr: "ignore" },
  );
  let target: { webSocketDebuggerUrl: string } | undefined;
  for (let i = 0; i < 50 && !target; i += 1) {
    await Bun.sleep(200);
    target = (await debugTargets())?.find((item) => item.type === "page");
  }
  if (!target) {
    chrome.kill();
    throw new Error(`Chrome 에 붙지 못했다 (${CHROME})`);
  }
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise<void>((resolve, reject) => {
    socket.onopen = () => resolve();
    socket.onerror = () => reject(new Error("소켓 오류"));
  });
  let nextId = 0;
  const pending = new Map<number, Waiter>();
  const requests: string[] = [];
  const problems: string[] = [];
  const mocks = new Map<string, MockResponse>();
  const send = <T = unknown>(method: string, params: object = {}) =>
    new Promise<T>((resolve, reject) => {
      const id = (nextId += 1);
      pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });

  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data)) as CdpMessage;
    if (message.id !== undefined) {
      const waiter = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) waiter?.reject(new Error(JSON.stringify(message.error)));
      else waiter?.resolve(message.result);
    } else if (message.method === "Network.requestWillBeSent") {
      const { request } = message.params as { request: { method: string; url: string } };
      requests.push(`${request.method} ${request.url}`);
    } else if (message.method === "Log.entryAdded") {
      const { level, text, url } = (message.params as { entry: { level: string; text: string; url?: string } }).entry;
      if (level === "error" || /Content Security Policy|Refused to/.test(text)) problems.push(`log(${level}): ${text} ${url ?? ""}`.trim());
    } else if (message.method === "Runtime.consoleAPICalled") {
      const { type, args } = message.params as { type: string; args: { value?: unknown; description?: string }[] };
      if (type === "error") problems.push(`console.error: ${args.map((a) => a.value ?? a.description ?? "").join(" ")}`);
    } else if (message.method === "Runtime.exceptionThrown") {
      const { exceptionDetails } = message.params as { exceptionDetails: { text: string; exception?: { description?: string } } };
      problems.push(`exception: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
    } else if (message.method === "Audits.issueAdded") {
      const { issue } = message.params as {
        issue: {
          code: string;
          details: {
            contentSecurityPolicyIssueDetails?: { violatedDirective: string; blockedURL?: string; contentSecurityPolicyViolationType: string; isReportOnly?: boolean };
          };
        };
      };
      const d = issue.details.contentSecurityPolicyIssueDetails;
      if (issue.code === "ContentSecurityPolicyIssue" && d) {
        problems.push(`csp: ${d.violatedDirective} ← ${d.blockedURL ?? "(inline)"} (${d.contentSecurityPolicyViolationType}${d.isReportOnly ? ", report-only" : ""})`);
      }
    } else if (message.method === "Fetch.requestPaused") {
      const { requestId, request } = message.params as { requestId: string; request: { url: string } };
      const hit = [...mocks].find(([part]) => request.url.includes(part));
      if (!hit) {
        void send("Fetch.continueRequest", { requestId });
      } else if (hit[1] === "fail") {
        void send("Fetch.failRequest", { requestId, errorReason: "ConnectionRefused" });
      } else {
        void send("Fetch.fulfillRequest", {
          requestId,
          responseCode: hit[1].status,
          responseHeaders: [{ name: "Content-Type", value: "application/json; charset=utf-8" }],
          body: Buffer.from(JSON.stringify(hit[1].json)).toString("base64"),
        });
      }
    }
  };
  await send("Page.enable");
  await send("Network.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Audits.enable");
  await send("Fetch.enable", { patterns: [{ urlPattern: "*/api/v1/*" }] });

  const page: Page = {
    requests,
    problems,
    raw: (method, params) => send(method, params),
    async viewport(width, height) {
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: width < 600 });
    },
    async goto(url) {
      await send("Page.navigate", { url });
      await page.waitFor("document.readyState === 'complete'", `load ${url}`);
      await Bun.sleep(350);
    },
    async evaluate<T = unknown>(expression: string) {
      const result = await send<{ exceptionDetails?: unknown; result: { value: T } }>("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(`evaluate 실패: ${JSON.stringify(result.exceptionDetails).slice(0, 400)}`);
      return result.result.value;
    },
    async wait(ms) {
      await Bun.sleep(ms);
    },
    mock(urlPart, response) {
      if (response) mocks.set(urlPart, response);
      else mocks.delete(urlPart);
    },
    async type(selector, text) {
      const ok = await page.evaluate<boolean>(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return false;
        el.focus();
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, ${JSON.stringify(text)});
        el.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
      })()`);
      if (!ok) throw new Error(`입력창을 찾지 못함: ${selector}`);
      await Bun.sleep(120);
    },
    async waitFor(expression, label = expression, timeoutMs = 6000) {
      for (let i = 0; i < timeoutMs / 100; i += 1) {
        if (await page.evaluate<boolean>(`Boolean(${expression})`).catch(() => false)) return;
        await Bun.sleep(100);
      }
      throw new Error(`기다리다 그만둠: ${label}`);
    },
    async clickText(text, selector = "a,button,label") {
      const found = await page.evaluate<boolean>(`(() => {
        const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((node) => node.textContent.replace(/\\s+/g, " ").includes(${JSON.stringify(text)}) && node.getClientRects().length > 0);
        if (!el) return false;
        el.click();
        return true;
      })()`);
      if (!found) throw new Error(`누를 것을 찾지 못함: ${text}`);
      await Bun.sleep(350);
    },
    async key(key) {
      const code = key === "Escape" ? 27 : key === "Enter" ? 13 : 0;
      await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key, code: key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code });
      await Bun.sleep(250);
    },
    async shot(name, full = false) {
      const { data } = await send<{ data: string }>("Page.captureScreenshot", { format: "png", captureBeyondViewport: full });
      await Bun.write(join(SHOTS, `${name}.png`), Buffer.from(data, "base64"));
    },
    async close() {
      socket.close();
      chrome.kill();
      await chrome.exited;
    },
  };
  return page;
}

/**
 * 브라우저가 알린 것 가운데 화면의 결함인 것: 보안 정책(CSP)에 막힌 것 · 콘솔 오류 · 잡히지 않은 예외.
 * "Failed to load resource" 는 뺀다 — 확인이 일부러 만든 응답 실패(429 · 503 · 없는 주소)와 API 서버 없이 보내는 분석 이벤트다.
 */
const RESPONSE_FAILURE = "log(error): Failed to load resource";
export function unexpectedProblems(page: Page): string[] {
  return [...new Set(page.problems)].filter((line) => !line.startsWith(RESPONSE_FAILURE));
}
/** 위의 것을 찍고 건수를 돌려준다 (0 이 아니면 확인은 실패다) */
export function printProblems(page: Page): number {
  const lines = unexpectedProblems(page);
  const ignored = page.problems.filter((line) => line.startsWith(RESPONSE_FAILURE)).length;
  console.log(`브라우저가 알린 문제 ${lines.length}건 (일부러 만든 응답 실패 ${ignored}건은 뺐다)`);
  for (const line of lines.slice(0, 20)) console.log(`  ${line.slice(0, 300)}`);
  return lines.length;
}

/** 확인 도구가 쓰는 주소. 기본은 run.ts 가 띄우는 빌드본 */
export const BASE = process.env.BASE ?? "http://127.0.0.1:4318";

/** 기기 저장 값의 본보기 (검사를 마친 INFP · 만 14세 이상 동의) */
export const SAMPLE_RESULT = { v: 1, typeCode: "INFP", source: "self", scoringVersion: "1.1.0", completedAt: "2026-12-27T00:00:00.000Z" };
export const sampleConsent = (ageGroup: "14plus" | "under14") => ({ v: 1, ageGroup, at: "2026-12-27T00:00:00.000Z" });

/** 상담 화면을 API 서버 없이 볼 때: 세션 발급을 정해 둔 응답으로 대신한다 (실제 모델 · 실제 서버를 부르지 않는다) */
export function mockSession(page: Page) {
  page.mock("/api/v1/session", { status: 200, json: { sessionToken: "screen-check", expiresAt: new Date(Date.now() + 3600_000).toISOString() } });
}
