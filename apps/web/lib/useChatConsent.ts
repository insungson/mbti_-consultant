"use client";

import { useSyncExternalStore } from "react";
import { currentAgeGroup, type AgeGroup } from "./chatStorage";
import { subscribeStorage } from "./storage";

const subscribeNothing = () => () => {};
const serverAgeGroup = () => null;

/**
 * 이 기기의 만 14세 확인. ready 가 false 인 동안(서버 렌더링 · 첫 하이드레이션)은 아직 읽지 않은 것이므로
 * '확인 전'으로 판단하면 안 된다. 고르면(saveConsent) 바로 다시 그린다.
 */
export function useChatConsent(): { ready: boolean; ageGroup: AgeGroup | null } {
  const ready = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false
  );
  const ageGroup = useSyncExternalStore(subscribeStorage, currentAgeGroup, serverAgeGroup);
  return { ready, ageGroup };
}
