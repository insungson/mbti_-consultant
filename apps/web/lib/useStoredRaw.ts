"use client";

import { useSyncExternalStore } from "react";
import { readRaw, subscribeStorage, type STORAGE_KEYS } from "./storage";

type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

const serverSnapshot = () => null;

/**
 * 기기에 저장된 값을 글자 그대로 읽는다. 서버 렌더링과 첫 하이드레이션에서는 null(저장 값 없음)이고,
 * 그 뒤 브라우저 값으로 바뀐다. 값이 바뀌면(이 탭 · 다른 탭) 다시 렌더링한다.
 */
export function useStoredRaw(key: StorageKey): string | null {
  return useSyncExternalStore(subscribeStorage, () => readRaw(key), serverSnapshot);
}
