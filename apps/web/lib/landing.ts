// 랜딩이 기기 저장 값에서 읽어 내는 상태. 순수 함수(테스트 대상).
// 규칙: docs/plan/user_flow_spec.md §4 — 진행 중 기록이 있으면 이어서 하기, 저장된 결과가 있으면 내 결과 다시 보기.
import { isTypeCode } from "./content";
import { readProgress, readResult } from "./storage";

export interface LandingState {
  /** 답한 문항이 하나라도 있는 진행 기록 */
  progress: {
    /** 답한 문항 수 */
    answered: number;
    /** 전체 문항 수 */
    total: number;
    /** 쪽마다 답한 비율 0~1 (진행 바 칸) */
    segments: number[];
  } | null;
  /** 저장된 결과의 유형 코드 */
  result: { typeCode: string } | null;
}

export const EMPTY_LANDING_STATE: LandingState = { progress: null, result: null };

/**
 * @param pageIds 쪽마다의 문항 id (packages/core 의 buildPages 결과에서 id만)
 * 문항 버전이 다른 기록은 없는 것으로 본다. 지우지는 않는다 — 검사 화면이 지우면서 안내한다(§5.3).
 */
export function landingState(
  progressRaw: string | null,
  resultRaw: string | null,
  questionsVersion: string,
  pageIds: string[][]
): LandingState {
  const state: LandingState = { progress: null, result: null };

  const progress = readProgress(progressRaw, questionsVersion);
  if (progress.status === "ok") {
    const { answers } = progress.progress;
    const perPage = pageIds.map((ids) => ids.filter((id) => answers[id] !== undefined).length);
    const answered = perPage.reduce((sum, n) => sum + n, 0);
    if (answered > 0) {
      state.progress = {
        answered,
        total: pageIds.reduce((sum, ids) => sum + ids.length, 0),
        segments: perPage.map((n, i) => n / pageIds[i].length),
      };
    }
  }

  const result = readResult(resultRaw);
  if (result.status === "ok" && isTypeCode(result.result.typeCode)) {
    state.result = { typeCode: result.result.typeCode };
  }

  return state;
}
