// 채점 골든 케이스 (docs/plan/architecture.md §5, 1단계 완료 기준).
// 기대값은 구현과 따로 계산해 둔 것이다. 형식과 고치는 규칙: test/golden/README.md
import { describe, expect, test } from "bun:test";
import { resolveResult, selfSelectedResult, toDisplayRatio } from "../src/assessment";
import type { Answers, AssessmentResult, TieBreakAnswers } from "../src/assessment";
import { questionsFile, readJson, scoringFile } from "./helpers";

interface GoldenFile {
  _meta: { questionsVersion: string; scoringVersion: string; completedAt: string };
  resolveResult: {
    id: string;
    description_ko: string;
    answers: Answers;
    tieBreaks?: TieBreakAnswers;
    expected?: AssessmentResult;
    expectedError?: string;
  }[];
  selfSelected: { typeCode: string; expected?: AssessmentResult; expectedError?: string }[];
  displayRatio: { percentage: number; dominant: number; opposite: number }[];
}

const golden = readJson<GoldenFile>("packages", "core", "test", "golden", "assessment-cases.json");
const { completedAt } = golden._meta;

/** 골든 파일의 오류 종류 → 구현이 내는 오류 문구 */
const ERROR_MESSAGE: Record<string, RegExp> = {
  "tiebreak-missing": /동점 축에 추가 질문 응답이 없음/,
  "tiebreak-invalid": /축의 극이 아님/,
  "answer-missing": /응답 누락/,
  "answer-invalid": /정수가 아님/,
  "type-invalid": /알 수 없는 유형 코드/,
};

describe("골든 파일과 데이터 버전", () => {
  test("문항·채점 규칙 버전이 골든 파일을 만든 때와 같다", () => {
    // 여기서 실패하면 data/ 가 바뀐 것이다. 골든 케이스를 규칙대로 다시 계산해 함께 고친다.
    expect(questionsFile._meta.version).toBe(golden._meta.questionsVersion);
    expect(scoringFile._meta.version).toBe(golden._meta.scoringVersion);
  });
});

describe("resolveResult", () => {
  for (const c of golden.resolveResult) {
    test(`${c.id} — ${c.description_ko}`, () => {
      const run = () =>
        resolveResult({ answers: c.answers, tieBreaks: c.tieBreaks, questionsFile, scoringFile, completedAt });
      if (c.expectedError) expect(run).toThrow(ERROR_MESSAGE[c.expectedError]);
      else expect(run()).toEqual(c.expected!);
    });
  }
});

describe("selfSelectedResult", () => {
  for (const c of golden.selfSelected) {
    test(`"${c.typeCode}"`, () => {
      const run = () => selfSelectedResult(c.typeCode, scoringFile, completedAt);
      if (c.expectedError) expect(run).toThrow(ERROR_MESSAGE[c.expectedError]);
      else {
        expect(run()).toEqual(c.expected!);
        expect(run().axes).toBeUndefined();
      }
    });
  }
});

describe("toDisplayRatio", () => {
  for (const c of golden.displayRatio) {
    test(`강도 ${c.percentage} → ${c.dominant} : ${c.opposite}`, () => {
      expect(toDisplayRatio(c.percentage)).toEqual({ dominant: c.dominant, opposite: c.opposite });
    });
  }
});
