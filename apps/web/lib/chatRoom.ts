// 대화 화면의 상태 (docs/plan/user_flow_spec.md §10, stage2_plan.md 2-6). 순수 함수(테스트 대상).
// - 기기에 남는 것은 끝난 주고받기뿐이다(thread). 보내는 중인 글 · 받는 중인 답변 · 실패한 글은 화면에만 있다.
// - 실패하면 보낸 글을 지우지 않고 그대로 보여 준다([다시 보내기]).
// - 위기 안내 카드는 서버가 알려 줬거나 브라우저가 본 경우 모두 뜬다. 실패한 글 아래에도 뜬다.
import type { ChatErrorView } from "./chatErrors";
import { EMPTY_THREAD, appendExchange, withPartner, type ChatThread } from "./chatStorage";

export interface RoomState {
  thread: ChatThread;
  /** 보낸 글과 지금까지 받은 답변 */
  pending: { message: string; reply: string } | null;
  /** 답을 받지 못한 글. 다시 보내거나 새 글을 보내면 사라진다 */
  failed: { message: string; view: ChatErrorView; crisis: boolean } | null;
  /** 마지막 답변이 최대 길이에서 잘렸다 (기기에는 남기지 않는다) */
  cutShort: boolean;
}

export type RoomAction =
  | { type: "send"; message: string }
  | { type: "text"; reply: string }
  | { type: "done"; reply: string; crisis: boolean; cutShort: boolean; at: string }
  | { type: "error"; view: ChatErrorView; crisis: boolean }
  /** 보내는 쪽이 끊었다 */
  | { type: "aborted" }
  | { type: "partner"; typeCode: string | null }
  | { type: "clear" };

export function initialRoom(thread: ChatThread): RoomState {
  return { thread, pending: null, failed: null, cutShort: false };
}

export function roomReducer(state: RoomState, action: RoomAction): RoomState {
  switch (action.type) {
    case "send":
      // 답을 받는 중에는 보내지 않는다
      if (state.pending) return state;
      return { ...state, pending: { message: action.message, reply: "" }, failed: null, cutShort: false };
    case "text":
      return state.pending ? { ...state, pending: { ...state.pending, reply: action.reply } } : state;
    case "done":
      if (!state.pending) return state;
      return {
        thread: appendExchange(state.thread, {
          message: state.pending.message,
          reply: action.reply,
          crisis: action.crisis,
          at: action.at,
        }),
        pending: null,
        failed: null,
        cutShort: action.cutShort,
      };
    case "error":
      if (!state.pending) return state;
      // 받던 글자는 버린다. 보낸 글은 남긴다
      return { ...state, pending: null, failed: { message: state.pending.message, view: action.view, crisis: action.crisis } };
    case "aborted":
      return state.pending ? { ...state, pending: null } : state;
    case "partner":
      if ((state.thread.partnerTypeCode ?? null) === action.typeCode) return state;
      return { ...state, thread: withPartner(state.thread, action.typeCode) };
    case "clear":
      return initialRoom(EMPTY_THREAD);
  }
}

export type RoomItem =
  | { kind: "mine"; key: string; text: string }
  /** streaming: 아직 받는 중인 답변 */
  | { kind: "theirs"; key: string; text: string; streaming: boolean }
  /** 답변의 첫 글자를 기다리는 중 */
  | { kind: "waiting"; key: string }
  | { kind: "crisis"; key: string }
  | { kind: "cutShort"; key: string }
  | { kind: "error"; key: string; view: ChatErrorView };

/** 인사말 아래에 차례로 그릴 것 */
export function roomItems(state: RoomState): RoomItem[] {
  const items: RoomItem[] = [];
  state.thread.messages.forEach((message, index) => {
    if (message.role === "user") {
      items.push({ kind: "mine", key: `m${index}`, text: message.content });
      return;
    }
    items.push({ kind: "theirs", key: `m${index}`, text: message.content, streaming: false });
    if (message.crisis) items.push({ kind: "crisis", key: `c${index}` });
  });
  if (state.cutShort && state.thread.messages.length > 0) items.push({ kind: "cutShort", key: "cut" });
  if (state.pending) {
    items.push({ kind: "mine", key: "pending", text: state.pending.message });
    if (state.pending.reply === "") items.push({ kind: "waiting", key: "waiting" });
    else items.push({ kind: "theirs", key: "streaming", text: state.pending.reply, streaming: true });
  }
  if (state.failed) {
    items.push({ kind: "mine", key: "failed", text: state.failed.message });
    if (state.failed.crisis) items.push({ kind: "crisis", key: "failed-crisis" });
    items.push({ kind: "error", key: "error", view: state.failed.view });
  }
  return items;
}

export type Draft =
  /** 보낼 수 있다. message 는 앞뒤 빈칸을 뺀 글 */
  | { status: "ok"; message: string }
  | { status: "empty" }
  | { status: "tooLong" }
  /** 답을 받는 중 */
  | { status: "busy" };

/** 입력창의 글을 보낼 수 있는지. 글자 수는 서버와 같이 문자열 길이(UTF-16 단위)로 센다 */
export function checkDraft(state: RoomState, text: string, maxChars: number): Draft {
  const message = text.trim();
  if (message.length > maxChars) return { status: "tooLong" };
  if (state.pending) return { status: "busy" };
  if (message === "") return { status: "empty" };
  return { status: "ok", message };
}

/** 대화에 남은 것이 있는지 ([대화 지우기]를 켤지) */
export function hasAnything(state: RoomState): boolean {
  return (
    state.thread.messages.length > 0 ||
    state.thread.partnerTypeCode !== undefined ||
    state.pending !== null ||
    state.failed !== null
  );
}

/** 답변을 문단으로 나눈다(빈 줄 기준). 문단 안의 줄바꿈은 그대로 둔다 */
export function paragraphs(text: string): string[] {
  return text
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter((part) => part !== "");
}
