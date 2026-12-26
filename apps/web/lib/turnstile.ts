// 봇 확인(Cloudflare Turnstile) 토큰 받기 (docs/plan/stage2_plan.md P7, 2-6)
// 대화 화면에서만 쓴다. 검사 · 리포트 화면은 Cloudflare 스크립트를 부르지 않는다.
// 공식 문서(2026-12-27 확인): 스크립트는 정해진 주소에서 그대로 받는다(복사해 두거나 거쳐 받지 않는다),
// 토큰은 한 번만 쓸 수 있고 5분 뒤에 만료된다, execution: "execute" 면 execute() 를 부를 때 확인이 시작된다.
// 위젯은 사람의 확인이 필요할 때만 보인다(appearance: "interaction-only").

/** api.js 가 만드는 window.turnstile 가운데 쓰는 것 */
export interface TurnstileApi {
  render(container: string, params: Record<string, unknown>): string | null | undefined;
  execute(container: string): void;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

export const TURNSTILE_SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** Cloudflare 가 공개한 시험용 사이트 키(언제나 통과, 어느 주소에서나 동작). 개발에서만 쓴다 */
export const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";

export interface TurnstileTokens {
  /** 새 토큰을 받는다. 부를 때마다 확인을 새로 한다(토큰은 한 번만 쓸 수 있다) */
  token(signal?: AbortSignal): Promise<string>;
  /** 화면을 떠날 때: 위젯을 치운다 */
  dispose(): void;
}

export interface TurnstileOptions {
  siteKey: string;
  /** 위젯을 그릴 자리의 CSS 선택자 (예: "#chat-check") */
  container: string;
  /** window.turnstile 을 준다. 기본: 스크립트를 불러온다 */
  loadApi?: () => Promise<TurnstileApi>;
  /** 이 시간 안에 끝나지 않으면 그만둔다 (사람의 확인을 기다리는 시간 포함) */
  timeoutMs?: number;
}

export function createTurnstileTokens(options: TurnstileOptions): TurnstileTokens {
  const loadApi = options.loadApi ?? loadTurnstileScript;
  const timeoutMs = options.timeoutMs ?? 120_000;
  let api: TurnstileApi | null = null;
  let widgetId: string | null = null;
  let disposed = false;
  /** 지금 기다리는 요청. 한 번에 하나만 있다 */
  let waiting: { resolve: (token: string) => void; reject: (error: Error) => void } | null = null;

  async function token(signal?: AbortSignal): Promise<string> {
    if (signal?.aborted) throw new Error("turnstile:aborted");
    const loaded = await loadApi();
    if (disposed) throw new Error("turnstile:disposed");
    if (signal?.aborted) throw new Error("turnstile:aborted");
    api = loaded;
    // 앞선 요청이 아직 기다리는 중이면 그쪽은 그만둔다(위젯은 하나다)
    waiting?.reject(new Error("turnstile:superseded"));

    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => settle(() => reject(new Error("turnstile:timeout"))), timeoutMs);
      const onAbort = () => settle(() => reject(new Error("turnstile:aborted")));
      const mine = {
        resolve: (value: string) => settle(() => resolve(value)),
        reject: (error: Error) => settle(() => reject(error)),
      };
      function settle(finish: () => void) {
        if (waiting !== mine) return;
        waiting = null;
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        finish();
      }
      waiting = mine;
      signal?.addEventListener("abort", onAbort);

      try {
        if (widgetId === null) {
          widgetId =
            loaded.render(options.container, {
              sitekey: options.siteKey,
              execution: "execute",
              appearance: "interaction-only",
              size: "flexible",
              language: "ko",
              // 실패하면 스스로 다시 하지 않는다. 다시 보낼 때 우리가 새로 시작한다
              retry: "never",
              "refresh-expired": "manual",
              "response-field": false,
              callback: (value: unknown) => {
                if (typeof value === "string" && value !== "") waiting?.resolve(value);
                else waiting?.reject(new Error("turnstile:empty"));
              },
              "error-callback": () => {
                waiting?.reject(new Error("turnstile:error"));
                return true; // 우리가 처리했다
              },
              "timeout-callback": () => waiting?.reject(new Error("turnstile:timeout")),
              "unsupported-callback": () => waiting?.reject(new Error("turnstile:unsupported")),
            }) ?? null;
          if (widgetId === null) throw new Error("turnstile:render");
        } else {
          // 지난 토큰은 이미 썼다. 처음 상태로 돌린다
          loaded.reset(widgetId);
        }
        loaded.execute(options.container);
      } catch (error) {
        mine.reject(error instanceof Error ? error : new Error("turnstile:error"));
      }
    });
  }

  function dispose() {
    disposed = true;
    waiting?.reject(new Error("turnstile:disposed"));
    if (api && widgetId !== null) {
      try {
        api.remove(widgetId);
      } catch {
        // 이미 사라진 위젯
      }
    }
    widgetId = null;
  }

  return { token, dispose };
}

let scriptLoading: Promise<TurnstileApi> | null = null;

/** Cloudflare 의 스크립트를 한 번만 불러온다. 실패하면 다음에 다시 시도할 수 있다 */
export function loadTurnstileScript(): Promise<TurnstileApi> {
  const existing = (window as { turnstile?: TurnstileApi }).turnstile;
  if (existing) return Promise.resolve(existing);
  scriptLoading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT_URL;
    script.onload = () => {
      const loaded = (window as { turnstile?: TurnstileApi }).turnstile;
      if (loaded) {
        resolve(loaded);
        return;
      }
      scriptLoading = null;
      reject(new Error("turnstile:script"));
    };
    script.onerror = () => {
      scriptLoading = null;
      script.remove();
      reject(new Error("turnstile:script"));
    };
    document.head.append(script);
  });
  return scriptLoading;
}
