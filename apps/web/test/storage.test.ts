// 기기 저장 읽기 규칙 (docs/plan/user_flow_spec.md §5.3 · §11.1). 1단계 완료 기준: 문항 버전이 바뀌면 진행 기록을 버리고 안내한다.
import { describe, expect, test } from "bun:test";
import type { AssessmentResult } from "@repo/core/assessment";
import { readProgress, readResult, serializeProgress, serializeResult } from "../lib/storage";

const progress = {
  questionsVersion: "1.1.0",
  answers: { q001: 5, q016: 1, q031: 7 },
  tieBreaks: {},
  page: 0,
  updatedAt: "2026-12-25T10:00:00+09:00",
};
const json = (value: unknown) => JSON.stringify(value);

describe("readProgress", () => {
  test("저장한 것이 없으면 none", () => {
    expect(readProgress(null, "1.1.0")).toEqual({ status: "none" });
  });

  test("저장한 그대로 읽는다", () => {
    const read = readProgress(serializeProgress(progress), "1.1.0");
    expect(read).toEqual({ status: "ok", progress: { v: 1, ...progress } });
  });

  test("문항 버전이 다르면 outdated → 기록을 버리고 안내한다", () => {
    expect(readProgress(serializeProgress(progress), "1.2.0")).toEqual({ status: "outdated" });
    expect(readProgress(serializeProgress({ ...progress, questionsVersion: "1.0.0" }), "1.1.0")).toEqual({
      status: "outdated",
    });
  });

  test("읽을 수 없는 값은 invalid", () => {
    const bad = [
      "{깨진 JSON",
      json(null),
      json([]),
      json({ ...progress }), // v 없음
      json({ v: 2, ...progress }), // 모르는 구조 버전
      json({ v: 1, ...progress, questionsVersion: 110 }),
      json({ v: 1, ...progress, answers: { q001: 8 } }),
      json({ v: 1, ...progress, answers: { q001: 4.5 } }),
      json({ v: 1, ...progress, answers: { q001: "5" } }),
      json({ v: 1, ...progress, tieBreaks: { EI: "S" } }),
      json({ v: 1, ...progress, tieBreaks: { XX: "E" } }),
      json({ v: 1, ...progress, page: -1 }),
      json({ v: 1, ...progress, page: 1.5 }),
      json({ v: 1, ...progress, updatedAt: undefined }),
    ];
    for (const raw of bad) expect(readProgress(raw, "1.1.0"), raw).toEqual({ status: "invalid" });
  });

  test("동점 추가 질문에서 고른 극을 함께 읽는다", () => {
    const withTies = { ...progress, tieBreaks: { EI: "I", JP: "P" } as const, page: 9 };
    const read = readProgress(serializeProgress(withTies), "1.1.0");
    expect(read.status === "ok" && read.progress.tieBreaks).toEqual({ EI: "I", JP: "P" });
  });
});

const tested: AssessmentResult = {
  typeCode: "INFP",
  source: "test",
  scoringVersion: "1.1.0",
  axes: {
    EI: { pole: "I", score: -12, percentage: 27, borderline: false, tieBroken: false },
    SN: { pole: "N", score: 0, percentage: 0, borderline: true, tieBroken: true },
    TF: { pole: "F", score: -30, percentage: 67, borderline: false, tieBroken: false },
    JP: { pole: "P", score: -4, percentage: 9, borderline: true, tieBroken: false },
  },
  completedAt: "2026-12-25T10:00:00+09:00",
};
const selfSelected: AssessmentResult = {
  typeCode: "ESTJ",
  source: "self",
  scoringVersion: "1.1.0",
  completedAt: "2026-12-25T10:00:00+09:00",
};

describe("readResult", () => {
  test("저장한 것이 없으면 none", () => {
    expect(readResult(null)).toEqual({ status: "none" });
  });

  test("검사 결과를 저장한 그대로 읽는다 (v 는 빼고 돌려준다)", () => {
    expect(readResult(serializeResult(tested))).toEqual({ status: "ok", result: tested });
  });

  test("직접 선택한 결과에는 성향 스펙트럼이 없다", () => {
    expect(readResult(serializeResult(selfSelected))).toEqual({ status: "ok", result: selfSelected });
    const withAxes = readResult(json({ v: 1, ...selfSelected, axes: tested.axes }));
    expect(withAxes.status === "ok" && withAxes.result.axes).toBeUndefined();
  });

  test("채점 규칙 버전이 달라도 결과는 보여 준다", () => {
    expect(readResult(serializeResult({ ...tested, scoringVersion: "1.0.0" })).status).toBe("ok");
  });

  test("읽을 수 없는 값은 invalid", () => {
    const bad = [
      "{깨진 JSON",
      json({ ...tested }), // v 없음
      json({ v: 2, ...tested }),
      json({ v: 1, ...tested, typeCode: "XXXX" }),
      json({ v: 1, ...tested, typeCode: "infp" }),
      json({ v: 1, ...tested, source: "guess" }),
      json({ v: 1, ...tested, axes: undefined }), // 검사 결과인데 축이 없음
      json({ v: 1, ...tested, axes: { ...tested.axes, JP: undefined } }),
      json({ v: 1, ...tested, axes: { ...tested.axes, EI: { ...tested.axes!.EI, pole: "S" } } }),
      json({ v: 1, ...tested, typeCode: "ENFP" }), // 유형 코드와 축의 극이 어긋남
      json({ v: 1, ...tested, completedAt: 0 }),
    ];
    for (const raw of bad) expect(readResult(raw), raw).toEqual({ status: "invalid" });
  });
});
