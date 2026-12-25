// 문항 순서·페이지 나누기 (docs/plan/user_flow_spec.md §5.2)
import { describe, expect, test } from "bun:test";
import { buildPages, countAnswered, findTies, isPageComplete, scoreAxes, tieBreakersFor } from "../src/assessment";
import type { Answers, QuestionsFile } from "../src/assessment";
import { questionsFile, scoringFile } from "./helpers";

const pages = buildPages(questionsFile);

describe("buildPages", () => {
  test("10쪽 × 6문항, 60문항이 한 번씩 나온다", () => {
    expect(pages.length).toBe(10);
    for (const page of pages) expect(page.length).toBe(6);
    expect(new Set(pages.flat().map((q) => q.id)).size).toBe(60);
  });

  test("어느 쪽에나 네 축이 모두 들어간다", () => {
    for (const page of pages) expect(new Set(page.map((q) => q.axis)).size).toBe(4);
  });

  test("같은 축 문항이 연달아 나오지 않는다 (쪽이 바뀌는 자리 포함)", () => {
    const flat = pages.flat();
    for (let i = 1; i < flat.length; i++) expect(flat[i].axis).not.toBe(flat[i - 1].axis);
  });

  test("축을 EI → SN → TF → JP 로 돌며 id 순서대로 뽑는다", () => {
    expect(pages.flat().slice(0, 8).map((q) => q.id)).toEqual([
      "q001", "q016", "q031", "q046", "q002", "q017", "q032", "q047",
    ]);
  });

  test("order 가 문항 목록과 맞지 않으면 오류", () => {
    const withOrder = (order: string[]): QuestionsFile => ({
      ...questionsFile,
      presentation: { ...questionsFile.presentation, order },
    });
    const order = questionsFile.presentation.order;
    expect(() => buildPages(withOrder(order.slice(1)))).toThrow();
    expect(() => buildPages(withOrder([order[1], ...order.slice(1)]))).toThrow();
    expect(() => buildPages(withOrder(["q999", ...order.slice(1)]))).toThrow();
  });
});

describe("진행 상태", () => {
  const firstPage = pages[0];
  const partial: Answers = Object.fromEntries(firstPage.slice(0, 5).map((q) => [q.id, 4]));
  const full: Answers = Object.fromEntries(firstPage.map((q) => [q.id, 4]));

  test("isPageComplete — 6문항을 모두 답해야 true", () => {
    expect(isPageComplete(firstPage, {})).toBe(false);
    expect(isPageComplete(firstPage, partial)).toBe(false);
    expect(isPageComplete(firstPage, full)).toBe(true);
  });

  test("countAnswered — 문항 목록에 없는 키는 세지 않는다", () => {
    expect(countAnswered({}, questionsFile)).toBe(0);
    expect(countAnswered(partial, questionsFile)).toBe(5);
    expect(countAnswered({ ...full, q999: 3 }, questionsFile)).toBe(6);
  });
});

describe("동점 확인", () => {
  const allFour: Answers = Object.fromEntries(questionsFile.questions.map((q) => [q.id, 4]));

  test("모두 4면 네 축이 모두 동점이고, 축마다 추가 질문이 하나씩 나온다", () => {
    const ties = findTies(scoreAxes(allFour, questionsFile, scoringFile));
    expect(ties).toEqual(["EI", "SN", "TF", "JP"]);
    expect(tieBreakersFor(ties, questionsFile).map((t) => t.axis)).toEqual(ties);
  });

  test("동점이 없으면 추가 질문도 없다", () => {
    const allSeven: Answers = Object.fromEntries(questionsFile.questions.map((q) => [q.id, 7]));
    expect(findTies(scoreAxes(allSeven, questionsFile, scoringFile))).toEqual([]);
  });
});
