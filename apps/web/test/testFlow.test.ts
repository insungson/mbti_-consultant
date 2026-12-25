// 검사 화면의 상태 전환 (docs/plan/user_flow_spec.md §5 · §6.2)
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { resolveResult, type Answers, type QuestionsFile, type ScoringFile } from "@repo/core/assessment";
import type { ProgressRead } from "../lib/storage";
import {
  createTestData,
  currentTieBreakers,
  initialTestState,
  nextUnanswered,
  pageRatios,
  testReducer,
  type TestAction,
  type TestState,
} from "../lib/testFlow";

const ROOT = join(import.meta.dir, "..", "..", "..");
const read = <T>(name: string) => JSON.parse(readFileSync(join(ROOT, "data", name), "utf-8")) as T;
const questionsFile = read<QuestionsFile>("questions.json");
const scoringFile = read<ScoringFile>("scoring.json");
const data = createTestData(questionsFile, scoringFile);
const ALL_IDS = data.pages.flat().map((q) => q.id);

const run = (state: TestState, ...actions: TestAction[]) => actions.reduce((s, a) => testReducer(s, a, data), state);
const fresh = () => initialTestState({ status: "none" }, false, data);
const answersOf = (ids: string[], value: number): Answers => Object.fromEntries(ids.map((id) => [id, value]));
const stored = (answers: Answers, page: number): ProgressRead => ({
  status: "ok",
  progress: { v: 1, questionsVersion: questionsFile._meta.version, answers, tieBreaks: {}, page, updatedAt: "2026-12-25T00:00:00.000Z" },
});
/** 모든 문항에 같은 값으로 답하고 마지막 쪽까지 간 상태 */
function answeredAll(value: number): TestState {
  let state = fresh();
  for (let page = 0; page < data.pages.length; page++) {
    for (const q of data.pages[page]) state = run(state, { type: "answer", id: q.id, value });
    if (page < data.pages.length - 1) state = run(state, { type: "next" });
  }
  return state;
}

describe("처음 상태", () => {
  test("기록이 없으면 첫 쪽부터", () => {
    expect(fresh()).toMatchObject({ phase: "questions", page: 0, answers: {}, versionReset: false });
  });

  test("다시 왔을 때는 이어서 할지 묻고, 같은 탭(새로고침)이면 묻지 않는다", () => {
    const progress = stored(answersOf(ALL_IDS.slice(0, 8), 5), 1);
    expect(initialTestState(progress, false, data)).toMatchObject({ phase: "gate", page: 1 });
    const same = initialTestState(progress, true, data);
    expect(same).toMatchObject({ phase: "questions", page: 1 });
    expect(Object.keys(same.answers).length).toBe(8);
  });

  test("문항이 바뀐 기록은 버리고 안내한다", () => {
    expect(initialTestState({ status: "outdated" }, true, data)).toMatchObject({ phase: "questions", page: 0, answers: {}, versionReset: true });
  });

  test("답이 없는 기록 · 읽을 수 없는 기록은 처음부터", () => {
    expect(initialTestState(stored({}, 3), false, data)).toEqual(fresh());
    expect(initialTestState({ status: "invalid" }, false, data)).toEqual(fresh());
  });

  test("저장된 쪽이 답한 범위를 넘으면 답하지 않은 첫 쪽으로 돌린다", () => {
    const state = initialTestState(stored(answersOf(ALL_IDS.slice(0, 8), 5), 7), true, data);
    expect(state.page).toBe(1);
  });

  test("문항에 없는 id는 버린다", () => {
    const state = initialTestState(stored({ q001: 5, q999: 3 }, 0), true, data);
    expect(state.answers).toEqual({ q001: 5 });
  });
});

describe("문항 쪽", () => {
  test("여섯 문항을 모두 답해야 다음 쪽으로 간다", () => {
    let state = fresh();
    for (const q of data.pages[0].slice(0, 5)) state = run(state, { type: "answer", id: q.id, value: 6 });
    expect(run(state, { type: "next" }).page).toBe(0);
    state = run(state, { type: "answer", id: data.pages[0][5].id, value: 2 }, { type: "next" });
    expect(state.page).toBe(1);
    expect(run(state, { type: "prev" }).page).toBe(0);
    expect(run(fresh(), { type: "prev" }).page).toBe(0);
  });

  test("1~7 정수가 아닌 값은 받지 않는다", () => {
    for (const value of [0, 8, 3.5, Number.NaN]) {
      expect(run(fresh(), { type: "answer", id: "q001", value }).answers).toEqual({});
    }
  });

  test("다음에 답할 문항: 방금 답한 문항 뒤에서 찾고, 없으면 앞에서 찾는다", () => {
    const page = data.pages[0];
    expect(nextUnanswered(page, {})?.id).toBe(page[0].id);
    expect(nextUnanswered(page, { [page[2].id]: 4 }, page[2].id)?.id).toBe(page[3].id);
    const allButFirst = answersOf(page.slice(1).map((q) => q.id), 4);
    expect(nextUnanswered(page, allButFirst, page[5].id)?.id).toBe(page[0].id);
    expect(nextUnanswered(page, answersOf(page.map((q) => q.id), 4))).toBeNull();
  });

  test("진행 바: 쪽마다 답한 비율", () => {
    const ratios = pageRatios(answersOf(ALL_IDS.slice(0, 9), 4), data);
    expect(ratios).toEqual([1, 0.5, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  test("다 답하지 않으면 결과 보기가 되지 않는다", () => {
    const state = { ...answeredAll(7), answers: answersOf(ALL_IDS.slice(1), 7) };
    expect(run(state, { type: "finish" }).phase).toBe("questions");
  });
});

describe("결과 보기", () => {
  test("동점이 없으면 바로 결과 정리 중으로 간다", () => {
    // 전부 7: 축 합계가 0이 아니다 (packages/core/test/golden)
    const state = run(answeredAll(7), { type: "finish" });
    expect(state).toMatchObject({ phase: "calculating", tieAxes: [] });
    const result = resolveResult({ answers: state.answers, tieBreaks: state.tieBreaks, questionsFile, scoringFile, completedAt: "t" });
    expect(result.typeCode).toBe("ENFJ");
  });

  test("전부 4로 답하면 추가 질문 네 개가 나오고, 고른 대로 유형이 정해진다", () => {
    let state = run(answeredAll(4), { type: "finish" });
    expect(state).toMatchObject({ phase: "tieBreak", tieAxes: ["EI", "SN", "TF", "JP"], tieIndex: 0 });
    expect(currentTieBreakers(state, data).map((t) => t.id)).toEqual(["tb_EI", "tb_SN", "tb_TF", "tb_JP"]);

    // 고르지 않으면 넘어가지 않는다
    expect(run(state, { type: "tieNext" }).tieIndex).toBe(0);
    // 그 축의 극이 아닌 값은 받지 않는다
    expect(run(state, { type: "pickTie", axis: "EI", pole: "N" }).tieBreaks).toEqual({});

    state = run(
      state,
      { type: "pickTie", axis: "EI", pole: "I" },
      { type: "tieNext" },
      { type: "pickTie", axis: "SN", pole: "N" },
      { type: "tieNext" },
      { type: "pickTie", axis: "TF", pole: "F" },
      { type: "tieNext" },
      { type: "pickTie", axis: "JP", pole: "P" }
    );
    expect(state).toMatchObject({ phase: "tieBreak", tieIndex: 3 });
    state = run(state, { type: "tieNext" });
    expect(state.phase).toBe("calculating");

    const result = resolveResult({ answers: state.answers, tieBreaks: state.tieBreaks, questionsFile, scoringFile, completedAt: "t" });
    expect(result.typeCode).toBe("INFP");
    expect(Object.values(result.axes ?? {}).every((axis) => axis.tieBroken && axis.percentage === 0)).toBe(true);
  });

  test("추가 질문에서 뒤로 가면 앞 질문, 첫 질문에서는 마지막 쪽으로 돌아간다", () => {
    let state = run(answeredAll(4), { type: "finish" }, { type: "pickTie", axis: "EI", pole: "E" }, { type: "tieNext" });
    expect(state.tieIndex).toBe(1);
    state = run(state, { type: "tieBack" });
    expect(state).toMatchObject({ phase: "tieBreak", tieIndex: 0 });
    state = run(state, { type: "tieBack" });
    expect(state).toMatchObject({ phase: "questions", page: data.pages.length - 1 });
    // 고른 것은 남아 있어서, 다시 결과 보기를 누르면 고르지 않은 첫 질문으로 간다
    expect(run(state, { type: "finish" })).toMatchObject({ phase: "tieBreak", tieIndex: 1 });
  });

  test("응답을 바꾸면 추가 질문에서 고른 것을 버린다", () => {
    let state = run(answeredAll(4), { type: "finish" }, { type: "pickTie", axis: "EI", pole: "E" }, { type: "tieBack" });
    state = run(state, { type: "answer", id: data.pages[9][0].id, value: 6 });
    expect(state.tieBreaks).toEqual({});
    // 같은 값을 다시 누른 것은 바꾼 것이 아니다
    const again = run(answeredAll(4), { type: "finish" }, { type: "pickTie", axis: "EI", pole: "E" }, { type: "tieBack" }, { type: "answer", id: data.pages[9][0].id, value: 4 });
    expect(again.tieBreaks).toEqual({ EI: "E" });
  });
});

describe("이어서 하기 · 처음부터", () => {
  test("이어서 하기는 답을 그대로 두고, 처음부터는 모두 비운다", () => {
    const gate = initialTestState(stored(answersOf(ALL_IDS.slice(0, 8), 5), 1), false, data);
    expect(run(gate, { type: "resume" })).toMatchObject({ phase: "questions", page: 1 });
    expect(Object.keys(run(gate, { type: "resume" }).answers).length).toBe(8);
    expect(run(gate, { type: "restart" })).toEqual(fresh());
  });

  test("묻는 동안에는 응답을 받지 않는다", () => {
    const gate = initialTestState(stored({ q001: 5 }, 0), false, data);
    expect(run(gate, { type: "answer", id: "q016", value: 3 })).toEqual(gate);
  });
});
