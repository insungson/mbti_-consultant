// data/questions.json ↔ data/scoring.json 이 서로 맞는지. 문항이나 규칙을 고친 뒤 어긋나면 여기서 잡힌다.
import { describe, expect, test } from "bun:test";
import type { AxisKey } from "../src/assessment";
import { questionsFile, scoringFile } from "./helpers";

const AXES: AxisKey[] = ["EI", "SN", "TF", "JP"];
const byId = new Map(questionsFile.questions.map((q) => [q.id, q]));

describe("문항 ↔ 채점 규칙", () => {
  test("60문항, id 중복 없음", () => {
    expect(questionsFile.questions.length).toBe(60);
    expect(byId.size).toBe(60);
  });

  test("채점 규칙의 문항 id 는 축마다 15개이고, 모두 그 축의 문항이다", () => {
    for (const axis of AXES) {
      const { poles, questionIds } = scoringFile.axes[axis];
      expect(questionIds.length).toBe(15);
      for (const id of questionIds) {
        const q = byId.get(id);
        expect(q, `${id} 가 questions.json 에 없음`).toBeDefined();
        expect(q!.axis).toBe(axis);
        expect(poles).toContain(q!.direction);
        expect(typeof q!.reverseScored).toBe("boolean");
      }
    }
  });

  test("채점 규칙이 60문항을 빠짐없이, 한 번씩 쓴다", () => {
    const used = AXES.flatMap((axis) => scoringFile.axes[axis].questionIds);
    expect(used.length).toBe(60);
    expect(new Set(used)).toEqual(new Set(byId.keys()));
  });

  test("가운데 값 4, 축 최대 점수 45 (15문항 × 3)", () => {
    expect(scoringFile.centerValue).toBe(4);
    for (const axis of AXES) expect(scoringFile.axes[axis].maxScore).toBe(45);
  });

  test("7점 척도 라벨이 1~7 순서로 있다 (스크린리더용)", () => {
    const { scale } = questionsFile.instructions;
    expect(scale.map((s) => s.value)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    for (const s of scale) expect(s.label.length).toBeGreaterThan(0);
  });
});

describe("동점 추가 질문", () => {
  test("축마다 하나씩 있고, 선택지는 [첫 번째 극, 두 번째 극] 순서다", () => {
    const tieBreakers = questionsFile.tieBreakers ?? [];
    expect(tieBreakers.map((t) => t.axis)).toEqual(AXES);
    for (const tb of tieBreakers) {
      expect(tb.options.map((o) => o.pole)).toEqual(scoringFile.axes[tb.axis].poles);
      for (const o of tb.options) expect(o.text_ko.length).toBeGreaterThan(0);
    }
  });
});
