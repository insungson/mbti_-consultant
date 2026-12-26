"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Button } from "@/components/Button";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FlowerCircle } from "@/components/Flower";
import { createChatClient, type ChatClient } from "@/lib/chatApi";
import type { ChatLimitsForScreen } from "@/lib/chatDisplay";
import { chatPath, readEntryParams } from "@/lib/chatEntry";
import { chatErrorText, chatErrorView } from "@/lib/chatErrors";
import {
  checkDraft,
  hasAnything,
  initialRoom,
  paragraphs,
  roomItems,
  roomReducer,
  type RoomAction,
  type RoomItem,
  type RoomState,
} from "@/lib/chatRoom";
import type { CrisisResource } from "@/lib/chatSafety";
import {
  PARTNER_PERSONA,
  clearThread,
  getDeviceId,
  loadThread,
  saveThread,
  toHistory,
  withPartner,
  type ChatThread,
} from "@/lib/chatStorage";
import { COUNSELORS, characterSrc, fill, flowCopy, getFlower, type Counselor, type PersonaId } from "@/lib/content";
import { track } from "@/lib/track";
import { createTurnstileTokens, type TurnstileTokens } from "@/lib/turnstile";
import { BottomSheet } from "./BottomSheet";
import { CrisisCard, ResourceList } from "./ResourceList";
import { TypePickerDialog } from "./TypePickerDialog";

export interface ChatRoomProps {
  counselor: Counselor;
  /** 내 유형 (기기에 저장된 결과) */
  typeCode: string;
  /** 아래는 서버 컴포넌트가 data/chat-display.json · chat-limits.json 에서 읽어 내려 준다 */
  greeting: string;
  starterQuestions: string[];
  disclaimer: string;
  resources: CrisisResource[];
  crisisKeywords: string[];
  limits: ChatLimitsForScreen;
  /** 봇 확인(Turnstile) 사이트 키 */
  siteKey: string;
}

type Sheet = "help" | "switch" | "partner" | "clear";

/** 대화를 기기에 둔다. 남길 것이 없으면 지운다. 저장하지 못하면 false */
function persist(personaId: PersonaId, thread: ChatThread): boolean {
  if (thread.messages.length === 0 && thread.partnerTypeCode === undefined) {
    clearThread(personaId);
    return true;
  }
  return saveThread(personaId, thread);
}

/** 주소에서 상대 유형을 뺀다. 화면에서 바꾸거나 지운 뒤 새로고침했을 때 주소의 값이 되살아나지 않게 한다 */
function dropPartnerFromAddress() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("partner")) return;
  url.searchParams.delete("partner");
  window.history.replaceState(null, "", `${url.pathname}${url.search}`);
}

/**
 * 상담사와의 대화 (user_flow_spec §10, design_spec §5.8, 시안 round2/05 · round3/05).
 * - 인사말은 정해진 글이다. 모델에 보내지 않고 대화에도 넣지 않는다
 * - 답변은 오는 대로 이어 붙인다. 화면 낭독기에는 다 온 뒤에 한 번 읽힌다
 * - 위기 안내 카드는 서버가 알려 줬거나 브라우저가 본 경우 모두 뜬다(서버에 닿지 못해도 뜬다)
 * - [도움받을 곳]은 언제나 열 수 있고 API 를 부르지 않는다
 * - 기기에는 끝난 주고받기만 남는다. 서버로는 최근 이력만 간다
 */
export function ChatRoom({
  counselor,
  typeCode,
  greeting,
  starterQuestions,
  disclaimer,
  resources,
  crisisKeywords,
  limits,
  siteKey,
}: ChatRoomProps) {
  const personaId = counselor.id;
  const { chat, chatErrors, helpButton, crisisCard, selfSelect } = flowCopy;
  const checkBoxId = `chat-check-${personaId}`;

  // 주소로 넘겨받은 값: 추천 질문은 입력창에 채워 두고(보내지 않는다), 상대 유형은 대화에 정해 둔다
  const entry = readEntryParams(useSearchParams(), personaId, starterQuestions.length);
  const [state, setState] = useState<RoomState>(() => {
    const thread = loadThread(personaId);
    return initialRoom(entry.partnerTypeCode ? withPartner(thread, entry.partnerTypeCode) : thread);
  });
  const [text, setText] = useState(() =>
    entry.starterIndex !== null ? (starterQuestions[entry.starterIndex] ?? "") : ""
  );
  const [saveFailed, setSaveFailed] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  /** 화면 낭독기에 한 번 읽어 줄 말 (기다리는 중 · 다 온 답변 · 오류) */
  const [announce, setAnnounce] = useState("");

  const stateRef = useRef(state);
  const sending = useRef<AbortController | null>(null);
  const clientRef = useRef<{ client: ChatClient; tokens: TurnstileTokens } | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  /** 대화의 끝을 보고 있었는지. 위로 올려 읽는 중이면 새 글이 와도 끌어내리지 않는다 */
  const atEnd = useRef(true);

  /** 상태를 바꾸고, 대화가 달라졌으면 기기에 둔다 */
  function update(action: RoomAction) {
    const before = stateRef.current;
    const next = roomReducer(before, action);
    if (next === before) return;
    stateRef.current = next;
    setState(next);
    if (next.thread !== before.thread) setSaveFailed(!persist(personaId, next.thread));
  }

  function getClient(): ChatClient {
    if (!clientRef.current) {
      const tokens = createTurnstileTokens({ siteKey, container: `#${checkBoxId}` });
      clientRef.current = {
        tokens,
        client: createChatClient({
          deviceId: getDeviceId,
          turnstileToken: (signal) => tokens.token(signal),
          safety: { keywords: crisisKeywords, resources },
        }),
      };
    }
    return clientRef.current.client;
  }

  useEffect(() => {
    // 주소로 넘겨받은 상대 유형을 기기에도 둔다
    persist(personaId, stateRef.current.thread);
    return () => {
      // 화면을 떠나면 받던 답변을 끊고 봇 확인 위젯을 치운다
      sending.current?.abort();
      sending.current = null;
      clientRef.current?.tokens.dispose();
      clientRef.current = null;
    };
  }, [personaId]);

  const items = roomItems(state);
  const lastKey = items.at(-1)?.key;
  const streamed = state.pending?.reply.length ?? 0;
  useEffect(() => {
    const log = logRef.current;
    if (log && atEnd.current) log.scrollTop = log.scrollHeight;
  }, [lastKey, streamed]);

  // 입력창은 글에 맞춰 네 줄까지 자란다
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 125)}px`;
  }, [text]);

  async function send(message: string) {
    if (stateRef.current.pending) return;
    const history = toHistory(stateRef.current.thread.messages, limits.history);
    const partnerTypeCode = personaId === PARTNER_PERSONA ? stateRef.current.thread.partnerTypeCode : undefined;
    const controller = new AbortController();
    sending.current = controller;
    atEnd.current = true;
    update({ type: "send", message });
    setAnnounce(chat.waiting);
    track("chat_message_sent", { personaId });

    const outcome = await getClient().send(
      { personaId, typeCode, message, history, ...(partnerTypeCode !== undefined && { partnerTypeCode }) },
      {
        signal: controller.signal,
        onText: (reply) => {
          if (sending.current === controller) update({ type: "text", reply });
        },
      }
    );
    // 그 사이에 대화를 지웠거나 화면을 떠났으면 늦게 온 결과는 버린다
    if (sending.current !== controller) return;
    sending.current = null;

    if (outcome.status === "aborted") {
      update({ type: "aborted" });
      return;
    }
    if (outcome.crisis) track("crisis_card_shown", {});
    if (outcome.status === "done") {
      update({
        type: "done",
        reply: outcome.reply,
        crisis: outcome.crisis,
        cutShort: outcome.cutShort,
        at: new Date().toISOString(),
      });
      setAnnounce(outcome.reply);
      return;
    }
    const view = chatErrorView(outcome.error);
    update({ type: "error", view, crisis: outcome.crisis });
    setAnnounce(chatErrorText(view, chatErrors, limits.maxChars));
    track("chat_error", { kind: view.trackKind });
  }

  const draft = checkDraft(state, text, limits.maxChars);
  const count = text.trim().length;

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (draft.status !== "ok") return;
    setText("");
    void send(draft.message);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // 한글을 조합하는 중의 Enter 는 글자를 확정하는 것이다(보내지 않는다). Safari 는 그때 keyCode 229 를 준다
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    submit();
  }

  function setPartner(partner: string | null) {
    update({ type: "partner", typeCode: partner });
    dropPartnerFromAddress();
  }

  function clearAll() {
    sending.current?.abort();
    sending.current = null;
    update({ type: "clear" });
    dropPartnerFromAddress();
    setAnnounce("");
    setSheet(null);
  }

  /** 창이 닫혔다고 알려 올 때: 그 창이 아직 열려 있는 것으로 돼 있을 때만 닫는다(다른 창으로 바꾼 직후일 수 있다) */
  const closeSheet = (which: Sheet) => () => setSheet((current) => (current === which ? null : current));

  const partner = personaId === PARTNER_PERSONA ? state.thread.partnerTypeCode : undefined;
  const face = characterSrc(counselor.character);

  function renderItem(item: RoomItem) {
    switch (item.kind) {
      case "mine":
        return (
          <p
            key={item.key}
            className="max-w-[270px] self-end rounded-bubble-mine bg-primary px-4 py-3 text-chat whitespace-pre-wrap text-surface"
          >
            <span className="sr-only">{chat.mineLabel}: </span>
            {item.text}
          </p>
        );
      case "theirs":
        return (
          // 받는 중인 답변은 낭독기에 읽히지 않게 한다(글자마다 읽지 않도록). 다 오면 한 번 읽어 준다
          <div key={item.key} className="flex items-end gap-2" aria-hidden={item.streaming || undefined}>
            <Image src={face} alt="" width={30} height={30} unoptimized className="shrink-0" />
            <div className="flex max-w-[286px] flex-col gap-2 rounded-bubble bg-surface px-4 py-3.5 text-chat">
              <span className="sr-only">{counselor.name}: </span>
              {paragraphs(item.text).map((paragraph, index) => (
                <p key={index} className="whitespace-pre-line">
                  {paragraph}
                </p>
              ))}
            </div>
          </div>
        );
      case "waiting":
        return (
          <div key={item.key} className="flex items-end gap-2" aria-hidden="true">
            <Image src={face} alt="" width={30} height={30} unoptimized className="shrink-0" />
            <div className="rounded-bubble bg-surface px-4 py-4">
              <WaitingDots className="bg-text-sub" />
            </div>
          </div>
        );
      case "crisis":
        return <CrisisCard key={item.key} title={crisisCard.title} body={crisisCard.body} resources={resources} />;
      case "cutShort":
        return (
          <p key={item.key} className="pl-[38px] text-caption text-text-sub">
            {chat.cutShort}
          </p>
        );
      case "error":
        return (
          <div key={item.key} className="flex flex-col gap-2.5 rounded-card-small bg-primary-tint px-3.5 py-3">
            <p className="text-chat">{chatErrorText(item.view, chatErrors, limits.maxChars)}</p>
            {item.view.canRetry && state.failed ? (
              <button
                type="button"
                onClick={() => void send(state.failed!.message)}
                className="min-h-touch-min self-start rounded-pill bg-primary px-4 text-chat text-surface hover:bg-primary-hover"
              >
                {chatErrors.retryButton}
              </button>
            ) : null}
          </div>
        );
    }
  }

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex shrink-0 items-center gap-1.5 border-b border-line bg-surface px-2 pt-3.5 pb-2.5">
        <Link
          href="/chat"
          aria-label={chat.backLabel}
          className="flex size-touch-min shrink-0 items-center justify-center rounded-pill text-text hover:text-text"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </Link>
        <Image src={face} alt="" width={36} height={36} unoptimized className="shrink-0" />
        <h1 className="flex min-w-0 flex-1 flex-col">
          <span className="font-display text-[17px] leading-[1.3] font-bold">{counselor.name}</span>
          {/* 낭독기가 이름과 역할을 붙여 읽지 않게 한다 */}
          <span className="sr-only">, </span>
          <span className="text-caption text-text-sub">{counselor.label}</span>
        </h1>
        <button
          type="button"
          aria-label={chat.switchLabel}
          onClick={() => setSheet("switch")}
          className="flex size-touch-min shrink-0 items-center justify-center rounded-pill bg-bg text-text"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M7 8h11l-3-3M17 16H6l3 3" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => setSheet("help")}
          className="h-touch-min shrink-0 rounded-pill px-3 text-chat text-primary inset-ring-[1.5px] inset-ring-primary hover:text-primary-hover"
        >
          {helpButton.label}
        </button>
      </header>
      <p className="shrink-0 bg-primary-tint px-4 py-2 text-caption">{disclaimer}</p>

      <div
        ref={logRef}
        onScroll={(event) => {
          const log = event.currentTarget;
          atEnd.current = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
        }}
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4"
      >
        <div className="flex items-end gap-2">
          <Image src={face} alt="" width={30} height={30} unoptimized className="shrink-0" />
          <p className="max-w-[286px] rounded-bubble bg-surface px-4 py-3.5 text-chat">
            <span className="sr-only">{counselor.name}: </span>
            {/* 인사말의 유형 자리는 꽃 이름으로 채운다(꽃 이름은 화면에만 쓴다) */}
            {fill(greeting, { nickname: getFlower(typeCode).name })}
          </p>
        </div>
        <div role="group" aria-label={chat.starterLabel} className="-mr-4 flex shrink-0 gap-2 overflow-x-auto pr-4 pl-[38px]">
          {starterQuestions.map((question) => (
            <button
              key={question}
              type="button"
              onClick={() => {
                setText(question);
                inputRef.current?.focus();
              }}
              className="min-h-touch-min max-w-[220px] shrink-0 rounded-card-small bg-chip px-3.5 py-2 text-left text-small leading-[1.45] text-text"
            >
              {question}
            </button>
          ))}
        </div>
        {personaId === PARTNER_PERSONA && !partner ? (
          <button
            type="button"
            onClick={() => setSheet("partner")}
            className="ml-[38px] flex min-h-touch-min items-center self-start rounded-pill bg-surface px-3.5 text-small text-text inset-ring inset-ring-line"
          >
            {chat.partnerChip}
          </button>
        ) : null}
        {items.map(renderItem)}
      </div>

      <div className="flex shrink-0 flex-col gap-2 border-t border-line bg-surface px-4 pt-3 pb-[max(22px,env(safe-area-inset-bottom))]">
        {saveFailed ? (
          <p role="status" className="text-caption text-text-sub">
            {chat.saveFailed}
          </p>
        ) : null}
        {partner ? (
          <p className="flex h-9 items-center gap-1.5 self-start rounded-pill bg-primary-tint pr-1 pl-1.5 text-small">
            <FlowerCircle typeCode={partner} size={24} decorative />
            {fill(chat.partnerLabel, { typeCode: partner })}
            <button
              type="button"
              aria-label={chat.partnerClearLabel}
              onClick={() => setPartner(null)}
              // 보이는 크기는 작게, 누르는 영역은 44px
              className="relative flex size-7 items-center justify-center rounded-pill text-text after:absolute after:-inset-2"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </p>
        ) : null}
        {/* 봇 확인 위젯의 자리. 사람의 확인이 필요할 때만 보인다 */}
        <div id={checkBoxId} />
        <form onSubmit={submit} className="flex items-end gap-2">
          <label htmlFor={`chat-input-${personaId}`} className="sr-only">
            {fill(chat.inputLabel, { name: counselor.name })}
          </label>
          <textarea
            id={`chat-input-${personaId}`}
            ref={inputRef}
            rows={1}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder={chat.inputPlaceholder}
            enterKeyHint="send"
            // 16px 보다 작으면 아이폰이 입력할 때 화면을 확대한다
            className="min-h-input flex-1 resize-none rounded-[24px] bg-bg px-4 py-[11px] text-[16px] leading-[1.6] text-text placeholder:text-text-sub"
          />
          <button
            type="submit"
            disabled={draft.status !== "ok"}
            className="flex h-input min-w-[76px] shrink-0 items-center justify-center rounded-pill bg-primary px-[18px] text-body text-surface hover:bg-primary-hover disabled:bg-disabled-bg disabled:text-disabled-text"
          >
            {state.pending ? (
              <>
                <WaitingDots className="bg-disabled-text" />
                <span className="sr-only">{chat.waiting}</span>
              </>
            ) : (
              chat.sendButton
            )}
          </button>
        </form>
        {draft.status === "tooLong" ? (
          <p role="status" className="text-caption text-text">
            {fill(chatErrors.tooLong, { max: limits.maxChars })}{" "}
            <span className="text-text-sub">{fill(chat.charCount, { count, max: limits.maxChars })}</span>
          </p>
        ) : count >= limits.maxChars * 0.8 ? (
          <p className="text-caption text-text-sub">{fill(chat.charCount, { count, max: limits.maxChars })}</p>
        ) : null}
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>

      <BottomSheet
        open={sheet === "help"}
        title={helpButton.sheetTitle}
        description={helpButton.sheetBody}
        onClose={closeSheet("help")}
        footer={
          <Button variant="tint" size="inline" onClick={() => setSheet(null)}>
            {chat.closeButton}
          </Button>
        }
      >
        <ResourceList resources={resources} />
      </BottomSheet>

      <BottomSheet
        open={sheet === "switch"}
        title={chat.switchTitle}
        onClose={closeSheet("switch")}
        footer={
          <>
            <Button
              variant="secondary"
              size="inline"
              className="flex-1"
              disabled={!hasAnything(state)}
              onClick={() => setSheet("clear")}
            >
              {chat.clearButton}
            </Button>
            <Button variant="tint" size="inline" className="flex-1" onClick={() => setSheet(null)}>
              {chat.closeButton}
            </Button>
          </>
        }
      >
        <ul className="flex flex-col gap-2 pb-1">
          {COUNSELORS.map((other) => {
            const inner = (
              <>
                <span className="flex size-12 shrink-0 items-center justify-center rounded-pill bg-surface">
                  <Image src={characterSrc(other.character)} alt="" width={38} height={38} unoptimized />
                </span>
                <span className="flex flex-1 items-baseline gap-1.5">
                  <span className="font-display text-[17px] font-bold">{other.name}</span>
                  <span className="text-small text-text-sub">{other.label}</span>
                </span>
              </>
            );
            return (
              <li key={other.id}>
                {other.id === personaId ? (
                  <p
                    aria-current="true"
                    className="flex min-h-16 items-center gap-3 rounded-card-small bg-primary-tint px-3 py-2 inset-ring-2 inset-ring-primary"
                  >
                    {inner}
                    <span className="text-caption text-primary-hover">{chat.switchCurrent}</span>
                  </p>
                ) : (
                  // 다른 상담사와의 대화로 간다. 지금 대화는 넘기지 않는다(상담사마다 따로 남는다)
                  <Link
                    href={chatPath(other.id)}
                    className="flex min-h-16 items-center gap-3 rounded-card-small bg-bg px-3 py-2 text-text no-underline hover:text-text"
                  >
                    {inner}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </BottomSheet>

      {personaId === PARTNER_PERSONA ? (
        <TypePickerDialog
          open={sheet === "partner"}
          title={chat.partnerPickTitle}
          hint={chat.partnerPickHint}
          confirmLabel={chat.partnerPickButton}
          cancelLabel={selfSelect.cancelButton}
          onConfirm={(code) => {
            setPartner(code);
            setSheet(null);
          }}
          onCancel={closeSheet("partner")}
        />
      ) : null}

      <ConfirmDialog
        open={sheet === "clear"}
        message={chat.clearConfirm}
        confirmLabel={chat.clearConfirmButton}
        cancelLabel={selfSelect.cancelButton}
        onConfirm={clearAll}
        onCancel={closeSheet("clear")}
      />
    </div>
  );
}

/** 기다림 표시: 점 세 개 */
function WaitingDots({ className }: { className: string }) {
  return (
    <span className="flex items-center gap-1" aria-hidden="true">
      {[0, 160, 320].map((delay) => (
        <span
          key={delay}
          className={`size-1.5 rounded-pill ${className}`}
          style={{ animation: "chat-dot 1.2s ease-in-out infinite", animationDelay: `${delay}ms` }}
        />
      ))}
    </span>
  );
}
