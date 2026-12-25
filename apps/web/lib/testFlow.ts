// 검사 화면의 상태와 전환. 순수 함수(테스트 대상) — 저장 · 이동 · 시간은 화면 쪽에서 한다.
// 규칙: docs/plan/user_flow_spec.md §5 (검사) · §6.2 (동점 추가 질문) · §7.1 (결과 정리 중)
import {
  buildPages,
  findTies,
  isPageComplete,
  scoreAxes,
  tieBreakersFor,
  type Answers,
  type AxisKey,
  type Pole,
  type Question,
  type QuestionsFile,
  type ScoringFile,
  type TieBreakAnswers,
  type TieBreaker,
} from "@repo/core/assessment";
import type { ProgressRead } from "./storage";

export type TestPhase =
  /** 다시 왔을 때: [이어서 하기] [처음부터] */
  | "gate"
  | "questions"
  /** 합계가 0인 축의 2지선다 */
  | "tieBreak"
  /** 결과 정리 중 → /result */
  | "calculating";

export interface TestState {
  phase: TestPhase;
  answers: Answers;
  tieBreaks: TieBreakAnswers;
  /** 보고 있는 쪽 (0부터) */
  page: number;
  /** 동점인 축 (결과 보기를 누른 시점에 계산) */
  tieAxes: AxisKey[];
  /** 보고 있는 추가 질문 (0부터) */
  tieIndex: number;
  /** 문항이 바뀌어 기록을 버렸다는 안내를 보여 줄지 */
  versionReset: boolean;
}

export type TestAction =
  | { type: "resume" }
  | { type: "restart" }
  | { type: "answer"; id: string; value: number }
  | { type: "next" }
  | { type: "prev" }
  /** 마지막 쪽의 [결과 보기] */
  | { type: "finish" }
  | { type: "pickTie"; axis: AxisKey; pole: Pole }
  | { type: "tieNext" }
  | { type: "tieBack" };

export interface TestData {
  pages: Question[][];
  questionsFile: QuestionsFile;
  scoringFile: ScoringFile;
}

export function createTestData(questionsFile: QuestionsFile, scoringFile: ScoringFile): TestData {
  return { pages: buildPages(questionsFile), questionsFile, scoringFile };
}

const FRESH: TestState = {
  phase: "questions",
  answers: {},
  tieBreaks: {},
  page: 0,
  tieAxes: [],
  tieIndex: 0,
  versionReset: false,
};

/**
 * 저장된 진행 기록으로 처음 상태를 정한다.
 * @param sameSession 이 탭에서 하던 검사인지(새로고침) — 그러면 묻지 않고 이어 간다
 */
export function initialTestState(read: ProgressRead, sameSession: boolean, data: TestData): TestState {
  if (read.status === "outdated") return { ...FRESH, versionReset: true };
  if (read.status !== "ok") return FRESH;

  const known = new Set(data.pages.flat().map((q) => q.id));
  const answers = Object.fromEntries(Object.entries(read.progress.answers).filter(([id]) => known.has(id)));
  if (Object.keys(answers).length === 0) return FRESH;

  return {
    ...FRESH,
    phase: sameSession ? "questions" : "gate",
    answers,
    tieBreaks: read.progress.tieBreaks,
    page: Math.min(read.progress.page, firstIncompletePage(answers, data)),
  };
}

/** 아직 다 답하지 않은 첫 쪽. 모두 답했으면 마지막 쪽 */
export function firstIncompletePage(answers: Answers, data: TestData): number {
  const index = data.pages.findIndex((page) => !isPageComplete(page, answers));
  return index === -1 ? data.pages.length - 1 : index;
}

/** 지금 쪽에서 아직 답하지 않은 첫 문항 (없으면 null) — '지금 문항' 표시와 자동 스크롤 기준 */
export function nextUnanswered(page: Question[], answers: Answers, afterId?: string): Question | null {
  const start = afterId ? page.findIndex((q) => q.id === afterId) + 1 : 0;
  const ordered = [...page.slice(start), ...page.slice(0, start)];
  return ordered.find((q) => answers[q.id] === undefined) ?? null;
}

/** 지금 보여 줄 추가 질문들 (동점 축 순서대로) */
export function currentTieBreakers(state: TestState, data: TestData): TieBreaker[] {
  return tieBreakersFor(state.tieAxes, data.questionsFile);
}

export function testReducer(state: TestState, action: TestAction, data: TestData): TestState {
  const lastPage = data.pages.length - 1;
  switch (action.type) {
    case "resume":
      return state.phase === "gate" ? { ...state, phase: "questions" } : state;

    case "restart":
      return FRESH;

    case "answer": {
      if (state.phase !== "questions") return state;
      if (!Number.isInteger(action.value) || action.value < 1 || action.value > 7) return state;
      if (state.answers[action.id] === action.value) return state;
      // 응답이 바뀌면 동점인 축도 달라질 수 있다 — 추가 질문에서 고른 것은 버린다
      return { ...state, answers: { ...state.answers, [action.id]: action.value }, tieBreaks: {} };
    }

    case "next":
      if (state.phase !== "questions" || state.page >= lastPage) return state;
      if (!isPageComplete(data.pages[state.page], state.answers)) return state;
      return { ...state, page: state.page + 1 };

    case "prev":
      if (state.phase !== "questions" || state.page === 0) return state;
      return { ...state, page: state.page - 1 };

    case "finish": {
      if (state.phase !== "questions" || state.page !== lastPage) return state;
      if (!data.pages.every((page) => isPageComplete(page, state.answers))) return state;
      const tieAxes = findTies(scoreAxes(state.answers, data.questionsFile, data.scoringFile));
      if (tieAxes.length === 0) return { ...state, phase: "calculating", tieAxes, tieBreaks: {} };
      const firstOpen = tieAxes.findIndex((axis) => state.tieBreaks[axis] === undefined);
      return { ...state, phase: "tieBreak", tieAxes, tieIndex: firstOpen === -1 ? tieAxes.length - 1 : firstOpen };
    }

    case "pickTie": {
      if (state.phase !== "tieBreak" || !state.tieAxes.includes(action.axis)) return state;
      const poles = data.scoringFile.axes[action.axis].poles as readonly Pole[];
      if (!poles.includes(action.pole)) return state;
      return { ...state, tieBreaks: { ...state.tieBreaks, [action.axis]: action.pole } };
    }

    case "tieNext": {
      if (state.phase !== "tieBreak") return state;
      if (state.tieBreaks[state.tieAxes[state.tieIndex]] === undefined) return state;
      if (state.tieIndex < state.tieAxes.length - 1) return { ...state, tieIndex: state.tieIndex + 1 };
      return { ...state, phase: "calculating" };
    }

    case "tieBack":
      if (state.phase !== "tieBreak") return state;
      if (state.tieIndex > 0) return { ...state, tieIndex: state.tieIndex - 1 };
      return { ...state, phase: "questions", page: lastPage };
  }
}

/** 쪽마다 답한 비율 0~1 (진행 바 칸) */
export function pageRatios(answers: Answers, data: TestData): number[] {
  return data.pages.map((page) => page.filter((q) => answers[q.id] !== undefined).length / page.length);
}
