// 랜딩이 기기 저장 값에서 읽어 내는 상태 (docs/plan/user_flow_spec.md §4)
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildPages, type QuestionsFile } from "@repo/core/assessment";
import { COUNSELORS, getFlower, reportSections } from "../lib/content";
import { EMPTY_LANDING_STATE, landingState } from "../lib/landing";
import { serializeProgress, serializeResult } from "../lib/storage";
import { TYPES_CARD_PREVIEW } from "../components/landing/TypesCard";

const ROOT = join(import.meta.dir, "..", "..", "..");
const questions = JSON.parse(readFileSync(join(ROOT, "data", "questions.json"), "utf-8")) as QuestionsFile;
const VERSION = questions._meta.version;
const pageIds = buildPages(questions).map((page) => page.map((q) => q.id));

function progressRaw(answeredIds: string[], questionsVersion = VERSION): string {
  return serializeProgress({
    questionsVersion,
    answers: Object.fromEntries(answeredIds.map((id) => [id, 4])),
    tieBreaks: {},
    page: 0,
    updatedAt: "2026-12-25T00:00:00.000Z",
  });
}

const RESULT_RAW = serializeResult({
  typeCode: "INFP",
  source: "self",
  scoringVersion: "1.1.0",
  completedAt: "2026-12-25T00:00:00.000Z",
});

describe("landingState", () => {
  test("저장된 것이 없으면 처음 상태다", () => {
    expect(landingState(null, null, VERSION, pageIds)).toEqual(EMPTY_LANDING_STATE);
  });

  test("진행 기록: 답한 문항 수와 쪽마다의 비율", () => {
    // 1~4쪽을 모두 답하고(24문항), 5쪽에서 3문항을 더 답했다
    const answered = [...pageIds.slice(0, 4).flat(), ...pageIds[4].slice(0, 3)];
    const { progress, result } = landingState(progressRaw(answered), null, VERSION, pageIds);
    expect(result).toBeNull();
    expect(progress).toEqual({ answered: 27, total: 60, segments: [1, 1, 1, 1, 0.5, 0, 0, 0, 0, 0] });
  });

  test("답한 문항이 없는 기록은 진행 중으로 보지 않는다", () => {
    expect(landingState(progressRaw([]), null, VERSION, pageIds).progress).toBeNull();
  });

  test("문항에 없는 id는 세지 않는다", () => {
    const state = landingState(progressRaw(["q001", "q999"]), null, VERSION, pageIds);
    expect(state.progress?.answered).toBe(1);
  });

  test("문항 버전이 다른 기록 · 읽을 수 없는 값은 없는 것으로 본다", () => {
    expect(landingState(progressRaw(["q001"], "0.9.0"), null, VERSION, pageIds).progress).toBeNull();
    expect(landingState("{깨진 값", "{깨진 값", VERSION, pageIds)).toEqual(EMPTY_LANDING_STATE);
  });

  test("결과가 있으면 유형 코드를 돌려준다 (진행 기록과 함께 있을 수 있다)", () => {
    expect(landingState(null, RESULT_RAW, VERSION, pageIds)).toEqual({ progress: null, result: { typeCode: "INFP" } });
    const both = landingState(progressRaw(["q001"]), RESULT_RAW, VERSION, pageIds);
    expect(both.result).toEqual({ typeCode: "INFP" });
    expect(both.progress?.answered).toBe(1);
  });
});

describe("data/counselors.json", () => {
  test("이름 · 라벨이 상담 프롬프트 파일과 같다", () => {
    // 웹은 상담 프롬프트 파일을 읽지 않는다. 테스트에서만 원본과 대조한다.
    const prompts = JSON.parse(readFileSync(join(ROOT, "data", "chatbot-prompts.json"), "utf-8")) as {
      personas: Record<string, { personaName: string; label: string }>;
    };
    expect(COUNSELORS.map((c): string => c.id)).toEqual(Object.keys(prompts.personas));
    for (const { id, name, label } of COUNSELORS) {
      expect({ name, label }).toEqual({ name: prompts.personas[id].personaName, label: prompts.personas[id].label });
    }
  });

  test("리포트의 상담 카드와 같은 순서 · 같은 상담사다", () => {
    expect(COUNSELORS.map((c): string => c.id)).toEqual(reportSections.finalCta.cards.map((card) => card.personaId));
  });

  test("캐릭터 그림이 있다", () => {
    for (const { character } of COUNSELORS) {
      expect(() => readFileSync(join(ROOT, "docs", "design", "assets", "characters", `${character}.svg`))).not.toThrow();
    }
  });
});

describe("랜딩 꽃 카드", () => {
  test("미리 보여 주는 꽃은 계절마다 하나씩이다", () => {
    expect(TYPES_CARD_PREVIEW.map((code) => getFlower(code).season)).toEqual(["spring", "summer", "autumn", "winter"]);
  });
});
