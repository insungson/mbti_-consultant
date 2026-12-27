"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { Button, ButtonLink } from "@/components/Button";
import { Notice } from "@/components/Notice";
import { entryStage, type EntryStage } from "@/lib/chatEntry";
import type { CrisisResource } from "@/lib/chatSafety";
import { saveConsent, type AgeGroup } from "@/lib/chatStorage";
import { flowCopy } from "@/lib/content";
import { saveSelfSelected } from "@/lib/storage";
import { track } from "@/lib/track";
import { useChatConsent } from "@/lib/useChatConsent";
import { useStoredResult } from "@/lib/useStoredResult";
import { ChatRoom, type ChatRoomProps } from "./ChatRoom";
import { EntryHeader } from "./EntryHeader";
import { TypePickerDialog } from "./TypePickerDialog";
import { Under14Screen } from "./Under14Screen";

/** 대화 화면에 넘길 것(내 유형은 기기에서 읽는다)과 진입 화면에 쓰는 것 */
export interface ChatEntryProps extends Omit<ChatRoomProps, "typeCode"> {
  /** 만 14세 미만 화면의 청소년상담 */
  youth: CrisisResource | null;
  /** 직접 고른 유형을 저장할 때 적는 채점 규칙 버전 */
  scoringVersion: string;
}

/**
 * 상담사 주소(/chat/[personaId])로 들어왔을 때의 흐름 (user_flow_spec §8 · §9):
 * 만 14세 미만 → 안내 화면 / 결과 없음 → 유형 게이트 / 확인 전 → 첫 진입 안내 / 그 뒤 → 대화.
 * 어느 단계에서도 주소가 바뀌지 않으므로, 유형을 고르거나 확인을 마치면 가려던 대화가 그대로 열린다.
 * 대화 전의 화면은 모두 API 없이 뜬다. 봇 확인 스크립트도 대화 화면에서 처음 글을 보낼 때에야 부른다.
 */
export function ChatEntry({ youth, scoringVersion, ...room }: ChatEntryProps) {
  const { counselor } = room;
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
      // 주소 뒤의 값(추천 질문 번호 · 상대 유형)은 브라우저에서만 읽는다. 화면 틀은 미리 만들어 둔 그대로 쓴다.
      // 상담사가 바뀌면 대화방을 새로 만든다(대화 · 입력창 · 받던 답변이 넘어가지 않게)
      <Suspense fallback={<EntryHeader counselor={counselor} asTitle />}>
        <ChatRoom key={counselor.id} {...room} typeCode={result.typeCode} />
      </Suspense>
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
      {/* 고르기 전에 자세한 안내를 읽을 수 있게 한다 (stage3_plan.md 3-5) */}
      <Link href="/privacy" className="inline-flex min-h-touch-min items-center self-start text-caption text-text-sub underline underline-offset-2">
        {flowCopy.landing.privacyLink}
      </Link>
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
