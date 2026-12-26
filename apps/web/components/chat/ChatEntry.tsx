"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { Button, ButtonLink } from "@/components/Button";
import { Notice } from "@/components/Notice";
import { entryStage, readEntryParams, type EntryStage } from "@/lib/chatEntry";
import type { CrisisResource } from "@/lib/chatSafety";
import { saveConsent, type AgeGroup } from "@/lib/chatStorage";
import { fill, flowCopy, getFlower, type Counselor } from "@/lib/content";
import { saveSelfSelected } from "@/lib/storage";
import { track } from "@/lib/track";
import { useChatConsent } from "@/lib/useChatConsent";
import { useStoredResult } from "@/lib/useStoredResult";
import { EntryHeader } from "./EntryHeader";
import { TypePickerDialog } from "./TypePickerDialog";
import { Under14Screen } from "./Under14Screen";

export interface ChatEntryProps {
  counselor: Counselor;
  /** 첫 말풍선 · 추천 질문 (data/chat-display.json, 서버 컴포넌트가 읽어 내려 준다) */
  greeting: string;
  starterQuestions: string[];
  /** 만 14세 미만 화면의 청소년상담 */
  youth: CrisisResource | null;
  /** 직접 고른 유형을 저장할 때 적는 채점 규칙 버전 */
  scoringVersion: string;
}

/**
 * 상담사 주소(/chat/[personaId])로 들어왔을 때의 흐름 (user_flow_spec §8 · §9):
 * 만 14세 미만 → 안내 화면 / 결과 없음 → 유형 게이트 / 확인 전 → 첫 진입 안내 / 그 뒤 → 대화.
 * 어느 단계에서도 주소가 바뀌지 않으므로, 유형을 고르거나 확인을 마치면 가려던 대화가 그대로 열린다.
 * 대화 전의 화면은 모두 API 없이 뜬다.
 */
export function ChatEntry({ counselor, greeting, starterQuestions, youth, scoringVersion }: ChatEntryProps) {
  const { ready, result } = useStoredResult();
  const consent = useChatConsent();
  const stage = entryStage({
    ready: ready && consent.ready,
    ageGroup: consent.ageGroup,
    hasResult: result !== null,
  });

  // 버튼을 눌러 다음 단계로 넘어가면(유형을 골랐다 · 확인을 마쳤다) 새 화면의 제목으로 초점을 옮긴다.
  // 눌렀던 버튼이 사라지므로, 그대로 두면 스크린리더 · 키보드 사용자는 화면이 바뀐 것을 알 수 없다.
  const previousStage = useRef<EntryStage>("loading");
  useEffect(() => {
    const moved = previousStage.current !== "loading" && previousStage.current !== stage;
    previousStage.current = stage;
    if (!moved) return;
    const title = document.querySelector<HTMLElement>("h1");
    if (!title) return;
    title.tabIndex = -1;
    title.focus();
  }, [stage]);

  if (stage === "under14") return <Under14Screen youth={youth} />;
  if (stage === "chat" && result) {
    return (
      <>
        <EntryHeader counselor={counselor} asTitle />
        {/* 주소 뒤의 값은 브라우저에서만 읽는다. 화면 틀은 미리 만들어 둔 그대로 쓴다 */}
        <Suspense fallback={<main className="flex-1" />}>
          <ChatRoomPlaceholder
            counselor={counselor}
            greeting={greeting}
            starterQuestions={starterQuestions}
            typeCode={result.typeCode}
          />
        </Suspense>
      </>
    );
  }
  return (
    <>
      <EntryHeader counselor={counselor} />
      {stage === "typeGate" ? <TypeGate scoringVersion={scoringVersion} /> : null}
      {stage === "notice" ? <ConsentNotice /> : null}
      {stage === "loading" ? <main className="flex-1" /> : null}
    </>
  );
}

/** 유형 게이트: [검사하기] [내 유형 고르기]. 고르면 이 주소에 그대로 남아 다음 단계로 간다 */
function TypeGate({ scoringVersion }: { scoringVersion: string }) {
  const [picking, setPicking] = useState(false);
  const [failed, setFailed] = useState(false);
  const { typeGate, selfSelect, result: resultCopy } = flowCopy;

  function pick(typeCode: string) {
    setPicking(false);
    const saved = saveSelfSelected({ typeCode, source: "self", scoringVersion, completedAt: new Date().toISOString() });
    if (!saved) {
      setFailed(true);
      return;
    }
    track("type_self_selected", { typeCode });
  }

  return (
    <Notice title={typeGate.title} lines={[typeGate.body]}>
      <ButtonLink href="/test">{typeGate.testButton}</ButtonLink>
      <Button variant="secondary" onClick={() => setPicking(true)}>
        {typeGate.pickButton}
      </Button>
      {failed ? (
        <p role="status" className="text-small text-text-sub">
          {resultCopy.saveFailed}
        </p>
      ) : null}
      <TypePickerDialog
        open={picking}
        title={selfSelect.title}
        hint={selfSelect.pickHint}
        confirmLabel={selfSelect.replaceConfirmButton}
        cancelLabel={selfSelect.cancelButton}
        onConfirm={pick}
        onCancel={() => setPicking(false)}
      />
    </Notice>
  );
}

/** 첫 진입 안내 (기기당 한 번). 두 버튼은 같은 크기다 */
function ConsentNotice() {
  const { chatNotice } = flowCopy;

  function choose(ageGroup: AgeGroup) {
    // 돌려받은 값이 이 기기에 적용되는 확인이다(만 14세 미만은 바뀌지 않는다)
    track("chat_consent", { ageGroup: saveConsent(ageGroup).ageGroup });
  }

  return (
    <main className="flex flex-1 flex-col gap-4 px-gutter pt-5 pb-[max(22px,env(safe-area-inset-bottom))]">
      <h1 className="type-screen-title">{chatNotice.title}</h1>
      <ol className="flex flex-col gap-3.5 rounded-card bg-surface px-4 py-4.5">
        {chatNotice.items.map((item, index) => (
          <li key={item} className="flex items-start gap-2.5">
            <span
              aria-hidden="true"
              className="mt-px flex size-6 shrink-0 items-center justify-center rounded-pill bg-primary-tint text-small text-primary-hover"
            >
              {index + 1}
            </span>
            <span>{item}</span>
          </li>
        ))}
      </ol>
      <div className="mt-auto flex flex-col gap-2.5 pt-3">
        <Button size="inline" onClick={() => choose("14plus")}>
          {chatNotice.adultButton}
        </Button>
        <Button variant="secondary" size="inline" onClick={() => choose("under14")}>
          {chatNotice.minorButton}
        </Button>
      </div>
    </main>
  );
}

/**
 * 대화 화면의 자리 표시. 대화 화면은 다음 항목(stage2_plan.md 2-6)에서 만든다.
 * 지금은 인사말과, 주소로 넘겨받은 추천 질문 · 상대 유형이 제대로 읽히는지만 보여 준다. API는 부르지 않는다.
 */
function ChatRoomPlaceholder({
  counselor,
  greeting,
  starterQuestions,
  typeCode,
}: Pick<ChatEntryProps, "counselor" | "greeting" | "starterQuestions"> & { typeCode: string }) {
  const { starterIndex, partnerTypeCode } = readEntryParams(useSearchParams(), counselor.id, starterQuestions.length);
  const { chat, placeholder } = flowCopy;
  return (
    <main className="flex flex-1 flex-col gap-3 px-gutter pt-4 pb-[max(22px,env(safe-area-inset-bottom))]">
      {/* 인사말의 유형 자리는 꽃 이름으로 채운다(꽃 이름은 화면에만 쓴다) */}
      <p className="max-w-[86%] self-start rounded-bubble bg-surface px-4 py-3 text-chat">
        {fill(greeting, { nickname: getFlower(typeCode).name })}
      </p>
      {partnerTypeCode ? (
        <p className="self-start rounded-pill bg-primary-tint px-3 py-1.5 text-small">
          {fill(chat.partnerLabel, { typeCode: partnerTypeCode })}
        </p>
      ) : null}
      {starterIndex !== null ? (
        <p className="self-start rounded-[14px] bg-chip px-3 py-2 text-small leading-[1.45]">
          {starterQuestions[starterIndex]}
        </p>
      ) : null}
      <div className="mt-auto flex flex-col gap-0.5 rounded-card-small bg-primary-tint px-4 py-3 text-center">
        <p>{placeholder.title}</p>
        <p className="text-small text-text-sub">{placeholder.body}</p>
      </div>
    </main>
  );
}
