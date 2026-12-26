// 기기 저장 (localStorage). 규칙: docs/plan/user_flow_spec.md §5.3 · §11.1
// - 서버에는 아무것도 보내지 않는다. 키 접두사에 상표명을 쓰지 않는다.
// - 모든 값에 버전(v)을 둔다. 구조가 다르면 읽지 않고 버린다.
// 위쪽은 순수 함수(테스트 대상), 아래쪽은 브라우저 저장소를 다루는 얇은 껍데기다.
import type { Answers, AssessmentResult, AxisKey, Pole, TieBreakAnswers } from "@repo/core/assessment";

export const STORAGE_KEYS = {
  progress: "ptype.progress",
  result: "ptype.result",
  // 상담 (읽기 규칙은 lib/chatStorage.ts)
  chatCareer: "ptype.chat.career",
  chatRelationship: "ptype.chat.relationship",
  chatGrowth: "ptype.chat.growth",
  chatConsent: "ptype.chatConsent",
  deviceId: "ptype.deviceId",
} as const;

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

const PROGRESS_VERSION = 1;
const RESULT_VERSION = 1;

/** 검사 진행 기록 */
export interface StoredProgress {
  v: typeof PROGRESS_VERSION;
  /** 이 기록을 만든 data/questions.json 버전 */
  questionsVersion: string;
  answers: Answers;
  tieBreaks: TieBreakAnswers;
  /** 보고 있던 쪽 (0부터) */
  page: number;
  updatedAt: string;
}

/** 저장된 결과 = 결과 객체(user_flow_spec §6.4) + v */
export type StoredResult = AssessmentResult & { v: typeof RESULT_VERSION };

export type ProgressRead =
  | { status: "none" }
  | { status: "ok"; progress: StoredProgress }
  /** 문항이 바뀌었다 → 기록을 버리고 "검사가 조금 바뀌어서 처음부터 시작해요"를 안내한다 */
  | { status: "outdated" }
  /** 읽을 수 없는 값 → 조용히 버린다 */
  | { status: "invalid" };

export type ResultRead = { status: "none" } | { status: "ok"; result: AssessmentResult } | { status: "invalid" };

const AXES: readonly AxisKey[] = ["EI", "SN", "TF", "JP"];
const POLES: Record<AxisKey, readonly Pole[]> = { EI: ["E", "I"], SN: ["S", "N"], TF: ["T", "F"], JP: ["J", "P"] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parse(raw: string | null): unknown {
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function isAnswers(value: unknown): value is Answers {
  return (
    isRecord(value) &&
    Object.values(value).every((v) => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 7)
  );
}

function isTieBreaks(value: unknown): value is TieBreakAnswers {
  return (
    isRecord(value) &&
    Object.entries(value).every(
      ([axis, pole]) => (AXES as readonly string[]).includes(axis) && (POLES[axis as AxisKey] as readonly unknown[]).includes(pole)
    )
  );
}

/** 저장된 진행 기록을 읽는다. currentQuestionsVersion 은 지금 data/questions.json 의 _meta.version */
export function readProgress(raw: string | null, currentQuestionsVersion: string): ProgressRead {
  const data = parse(raw);
  if (data === undefined) return { status: "none" };
  if (!isRecord(data) || data.v !== PROGRESS_VERSION) return { status: "invalid" };
  if (typeof data.questionsVersion !== "string") return { status: "invalid" };
  if (data.questionsVersion !== currentQuestionsVersion) return { status: "outdated" };
  if (
    !isAnswers(data.answers) ||
    !isTieBreaks(data.tieBreaks) ||
    typeof data.page !== "number" ||
    !Number.isInteger(data.page) ||
    data.page < 0 ||
    typeof data.updatedAt !== "string"
  ) {
    return { status: "invalid" };
  }
  return {
    status: "ok",
    progress: {
      v: PROGRESS_VERSION,
      questionsVersion: data.questionsVersion,
      answers: data.answers,
      tieBreaks: data.tieBreaks,
      page: data.page,
      updatedAt: data.updatedAt,
    },
  };
}

function isAxisResult(value: unknown, axis: AxisKey): boolean {
  return (
    isRecord(value) &&
    (POLES[axis] as readonly unknown[]).includes(value.pole) &&
    typeof value.score === "number" &&
    typeof value.percentage === "number" &&
    typeof value.borderline === "boolean" &&
    typeof value.tieBroken === "boolean"
  );
}

/** 저장된 결과를 읽는다. 채점 규칙 버전이 달라도 결과는 그대로 보여 준다(다시 검사하면 덮어쓴다) */
export function readResult(raw: string | null): ResultRead {
  const data = parse(raw);
  if (data === undefined) return { status: "none" };
  if (!isRecord(data) || data.v !== RESULT_VERSION) return { status: "invalid" };
  const { typeCode, source, scoringVersion, completedAt, axes } = data;
  if (
    typeof typeCode !== "string" ||
    !/^[EI][SN][TF][JP]$/.test(typeCode) ||
    typeof scoringVersion !== "string" ||
    typeof completedAt !== "string"
  ) {
    return { status: "invalid" };
  }
  if (source === "self") {
    // 직접 선택한 결과에는 성향 스펙트럼이 없다
    return { status: "ok", result: { typeCode, source, scoringVersion, completedAt } };
  }
  if (source !== "test" || !isRecord(axes) || !AXES.every((axis) => isAxisResult(axes[axis], axis))) {
    return { status: "invalid" };
  }
  // 유형 코드와 축별 극이 어긋난 값은 믿지 않는다
  const fromAxes = AXES.map((axis) => (axes[axis] as { pole: string }).pole).join("");
  if (fromAxes !== typeCode) return { status: "invalid" };
  return {
    status: "ok",
    result: { typeCode, source, scoringVersion, completedAt, axes: axes as AssessmentResult["axes"] },
  };
}

export function serializeProgress(progress: Omit<StoredProgress, "v">): string {
  return JSON.stringify({ v: PROGRESS_VERSION, ...progress });
}

export function serializeResult(result: AssessmentResult): string {
  return JSON.stringify({ v: RESULT_VERSION, ...result });
}

// ── 브라우저 저장소 ─────────────────────────────────────────────────────────
// 서버 렌더링 중이거나 저장소를 쓸 수 없는 환경(사생활 보호 모드 등)에서는 조용히 넘어간다.

function store(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

// 같은 탭 안에서 저장소가 바뀐 것을 알리는 이벤트. 다른 탭의 변경은 브라우저의 storage 이벤트로 온다.
const CHANGE_EVENT = "ptype:storage";

function notify(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGE_EVENT));
}

function write(key: string, value: string): boolean {
  try {
    const target = store();
    if (!target) return false;
    target.setItem(key, value);
    notify();
    return true;
  } catch {
    return false; // 저장 공간 부족 등
  }
}

function remove(key: string): void {
  try {
    store()?.removeItem(key);
    notify();
  } catch {
    // 지울 수 없으면 그대로 둔다
  }
}

function read(key: string): string | null {
  try {
    return store()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** 저장된 값을 해석하지 않고 그대로 읽는다. 지우지 않는다(랜딩처럼 보기만 하는 화면용) */
export function readRaw(key: StorageKey): string | null {
  return read(key);
}

/** 글자 그대로 저장한다. 저장하지 못하면(저장 공간 부족 · 사생활 보호 모드) false */
export function writeRaw(key: StorageKey, value: string): boolean {
  return write(key, value);
}

export function removeRaw(key: StorageKey): void {
  remove(key);
}

/** 저장하지 못해 메모리에만 둔 값이 바뀌었을 때, 저장소를 보고 있는 화면을 다시 그리게 한다 */
export function notifyStorageChange(): void {
  notify();
}

/** 저장소가 바뀔 때마다 불린다(이 탭 · 다른 탭). 돌려준 함수로 해제한다 */
export function subscribeStorage(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

// ── 검사 세션 표시 (sessionStorage) ─────────────────────────────────────────
// 이 탭에서 검사를 하고 있었는지만 적는다(값은 "1"). 새로고침하면 묻지 않고 이어 가고,
// 탭을 닫았다가 다시 오면 [이어서 하기] [처음부터]를 묻기 위한 것이다(user_flow_spec §5.3).
const TEST_SESSION_KEY = "ptype.testSession";

export function hasTestSession(): boolean {
  try {
    return typeof window !== "undefined" && window.sessionStorage.getItem(TEST_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function markTestSession(): void {
  try {
    if (typeof window !== "undefined") window.sessionStorage.setItem(TEST_SESSION_KEY, "1");
  } catch {
    // 적을 수 없으면 다음에 한 번 더 묻게 될 뿐이다
  }
}

/** 진행 기록을 읽는다. 쓸 수 없는 기록(outdated · invalid)은 이때 지운다 */
export function loadProgress(currentQuestionsVersion: string): ProgressRead {
  const result = readProgress(read(STORAGE_KEYS.progress), currentQuestionsVersion);
  if (result.status === "outdated" || result.status === "invalid") remove(STORAGE_KEYS.progress);
  return result;
}

export function saveProgress(progress: Omit<StoredProgress, "v">): boolean {
  return write(STORAGE_KEYS.progress, serializeProgress(progress));
}

export function clearProgress(): void {
  remove(STORAGE_KEYS.progress);
}

export function loadResult(): ResultRead {
  const result = readResult(read(STORAGE_KEYS.result));
  if (result.status === "invalid") remove(STORAGE_KEYS.result);
  return result;
}

/** 직접 고른 유형을 결과로 저장한다. 하던 검사가 있어도 진행 기록은 그대로 둔다 */
export function saveSelfSelected(result: AssessmentResult): boolean {
  return write(STORAGE_KEYS.result, serializeResult(result));
}

/** 결과를 저장하고 진행 기록을 지운다 (user_flow_spec §11.1: 결과 저장 직후) */
export function saveResult(result: AssessmentResult): boolean {
  const saved = write(STORAGE_KEYS.result, serializeResult(result));
  if (saved) clearProgress();
  return saved;
}
