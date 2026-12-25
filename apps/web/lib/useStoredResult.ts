"use client";

import type { AssessmentResult } from "@repo/core/assessment";
import { useMemo, useSyncExternalStore } from "react";
import { storedResult } from "./resultView";
import { STORAGE_KEYS } from "./storage";
import { useStoredRaw } from "./useStoredRaw";

const subscribeNothing = () => () => {};

/**
 * 기기에 저장된 결과. ready 가 false 인 동안(서버 렌더링 · 첫 하이드레이션)은 아직 읽지 않은 것이므로
 * '결과 없음'으로 판단하면 안 된다.
 */
export function useStoredResult(): { ready: boolean; result: AssessmentResult | null } {
  const ready = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false
  );
  const raw = useStoredRaw(STORAGE_KEYS.result);
  const result = useMemo(() => storedResult(raw), [raw]);
  return { ready, result };
}
