"use client";

import {
  countAnswered,
  resolveResult,
  type QuestionsFile,
  type ScoringFile,
} from "@repo/core/assessment";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useReducer, useSyncExternalStore } from "react";
import { Footer } from "@/components/Footer";
import { ProgressBar } from "@/components/ProgressBar";
import { characterSrc, fill, flowCopy } from "@/lib/content";
import { resultPath, typePath } from "@/lib/resultView";
import {
  STORAGE_KEYS,
  clearProgress,
  hasTestSession,
  markTestSession,
  readProgress,
  readRaw,
  saveProgress,
  saveResult,
} from "@/lib/storage";
import {
  createTestData,
  currentTieBreakers,
  initialTestState,
  nextUnanswered,
  pageRatios,
  testReducer,
  type TestAction,
  type TestData,
  type TestState,
} from "@/lib/testFlow";
import { track } from "@/lib/track";
import { BottomBar } from "./BottomBar";
import { Calculating } from "./Calculating";
import { QuestionCard, questionElementId } from "./QuestionCard";
import { ResumeGate } from "./ResumeGate";
import { TestHeader } from "./TestHeader";
import { TieBreakStep } from "./TieBreakStep";

const subscribeNothing = () => () => {};

/**
 * 검사 화면 전체: 문항 10쪽 → (동점이면) 추가 질문 → 결과 정리 중 → 내 결과(/result/[code]).
 * 서버는 빈 틀만 그린다. 진행 기록이 기기에만 있어서, 브라우저에서 읽은 뒤에야 어느 화면인지 정해진다.
 */
export function TestFlow({ questionsFile, scoringFile }: { questionsFile: QuestionsFile; scoringFile: ScoringFile }) {
  const inBrowser = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false
  );
  const data = useMemo(() => createTestData(questionsFile, scoringFile), [questionsFile, scoringFile]);
  // Next.js 는 지나간 화면의 상태를 보존한다(Activity). 검사 상태의 원본은 기기 저장 값이므로,
  // 새로 들어올 때마다(링크 · push · replace) 저장 값에서 다시 시작하게 한다. 브라우저 뒤로 · 앞으로는 보존된 상태를 쓴다.
  const { bfcacheId } = useRouter();
  if (!inBrowser) return <main className="flex-1" aria-busy="true" />;
  return <TestSession key={bfcacheId} data={data} />;
}

function TestSession({ data }: { data: TestData }) {
  const { questionsFile, scoringFile, pages } = data;
  const questionsVersion = questionsFile._meta.version;
  const router = useRouter();
  // 보존된 다른 화면과 id · 라디오 묶음 이름이 겹치지 않게 한다
  const uid = useId();
  const [state, dispatch] = useReducer(
    (current: TestState, action: TestAction) => testReducer(current, action, data),
    undefined,
    // 읽기만 한다. 못 쓰는 기록은 아래 저장 단계에서 지워진다
    () => initialTestState(readProgress(readRaw(STORAGE_KEYS.progress), questionsVersion), hasTestSession(), data)
  );
  const { phase, answers, tieBreaks, page } = state;

  // 응답할 때마다 기기에 저장한다 (user_flow_spec §5.3)
  useEffect(() => {
    if (phase !== "questions" && phase !== "tieBreak") return;
    if (Object.keys(answers).length === 0) {
      clearProgress();
      return;
    }
    markTestSession();
    saveProgress({ questionsVersion, answers, tieBreaks, page, updatedAt: new Date().toISOString() });
  }, [phase, answers, tieBreaks, page, questionsVersion]);

  // 쪽 · 단계가 바뀌면 맨 위에서 시작한다
  useEffect(() => {
    window.scrollTo(0, 0);
    if (phase === "questions") track("test_page_reached", { page: page + 1 });
  }, [phase, page, state.tieIndex]);

  useEffect(() => {
    if (phase === "tieBreak") track("tiebreak_shown", { axes: state.tieAxes.length });
  }, [phase, state.tieAxes.length]);

  // 결과 정리 중: 결과를 저장하고(진행 기록은 이때 지워진다) 잠깐 뒤 결과 화면으로 간다
  useEffect(() => {
    if (phase !== "calculating") return;
    const result = resolveResult({
      answers,
      tieBreaks,
      questionsFile,
      scoringFile,
      completedAt: new Date().toISOString(),
    });
    // 저장할 수 없는 브라우저에서는 '내 결과'를 만들 수 없으므로, 같은 유형의 공개 리포트를 보여 준다
    const destination = saveResult(result) ? resultPath(result.typeCode) : typePath(result.typeCode);
    track("test_complete", { typeCode: result.typeCode });
    router.prefetch(destination);
    const timer = window.setTimeout(() => router.replace(destination), flowCopy.calculating.durationMs);
    return () => window.clearTimeout(timer);
  }, [phase, answers, tieBreaks, questionsFile, scoringFile, router]);

  const answered = countAnswered(answers, questionsFile);
  const total = questionsFile.questions.length;
  const segments = pageRatios(answers, data);

  if (phase === "calculating") return <Calculating />;

  if (phase === "gate") {
    return (
      <ResumeGate
        answered={answered}
        total={total}
        segments={segments}
        onResume={() => {
          markTestSession();
          dispatch({ type: "resume" });
        }}
        onRestart={() => {
          markTestSession();
          dispatch({ type: "restart" });
        }}
      />
    );
  }

  if (phase === "tieBreak") {
    const tieBreakers = currentTieBreakers(state, data);
    const tieBreaker = tieBreakers[state.tieIndex];
    return (
      <TieBreakStep
        // 질문이 바뀌면 새로 그려 초점 · 선택 표시가 앞 질문에서 넘어오지 않게 한다
        key={tieBreaker.id}
        tieBreaker={tieBreaker}
        index={state.tieIndex}
        count={tieBreakers.length}
        picked={tieBreaks[tieBreaker.axis]}
        onPick={(pole) => dispatch({ type: "pickTie", axis: tieBreaker.axis, pole })}
        onBack={() => dispatch({ type: "tieBack" })}
        onNext={() => dispatch({ type: "tieNext" })}
      />
    );
  }

  const { test } = flowCopy;
  const questions = pages[page];
  const current = nextUnanswered(questions, answers);
  const complete = current === null;
  const lastPage = page === pages.length - 1;

  function handleAnswer(questionId: string, value: number) {
    const first = answers[questionId] === undefined;
    dispatch({ type: "answer", id: questionId, value });
    if (answered === 0) track("test_start", {});
    if (!first) return;
    // 처음 답한 문항이면 다음에 답할 문항으로 옮겨 간다. 답을 고치는 중에는 화면을 움직이지 않는다
    const next = nextUnanswered(questions, { ...answers, [questionId]: value }, questionId);
    if (!next) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() => {
      document
        .getElementById(questionElementId(uid, next.id))
        ?.scrollIntoView({ block: "center", behavior: reduceMotion ? "auto" : "smooth" });
    });
  }

  return (
    <>
      <div className="sticky top-0 z-10 flex flex-col gap-1.5 bg-bg px-gutter pt-3 pb-2">
        <TestHeader
          title={test.pageTitle[page]}
          right={fill(test.progress, { page: page + 1, totalPages: pages.length })}
        />
        <ProgressBar segments={segments} value={answered} max={total} label={test.progressLabel} />
      </div>
      <main className="flex flex-1 flex-col gap-1.5 px-gutter pt-1.5 pb-4">
        {state.versionReset && page === 0 ? (
          <p role="status" className="rounded-card-small bg-primary-tint px-3.5 py-3 text-chat">
            {test.versionReset}
          </p>
        ) : null}
        {page === 0 ? (
          <div className="flex items-center gap-2.5 py-1.5">
            <Image src={characterSrc("um")} alt="" width={40} height={40} unoptimized className="shrink-0" />
            <p className="text-chat">
              {questionsFile.instructions.text_ko} {test.introNote}
            </p>
          </div>
        ) : null}
        {questions.map((question) => (
          <QuestionCard
            key={question.id}
            uid={uid}
            question={question}
            value={answers[question.id]}
            current={current?.id === question.id}
            scale={questionsFile.instructions.scale}
            onAnswer={handleAnswer}
          />
        ))}
      </main>
      <Footer />
      <BottomBar
        note={complete ? undefined : test.pageIncomplete}
        onPrev={page > 0 ? () => dispatch({ type: "prev" }) : undefined}
        nextLabel={lastPage ? test.finishButton : test.nextButton}
        nextDisabled={!complete}
        onNext={() => dispatch({ type: lastPage ? "finish" : "next" })}
      />
    </>
  );
}
