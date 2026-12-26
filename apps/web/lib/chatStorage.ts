// 상담의 기기 저장 (localStorage). 규칙: docs/plan/user_flow_spec.md §9 · §10.6 · §11.1, stage2_plan.md 2-4
// - 대화는 상담사별로 이 기기에만 둔다. 서버에는 보내는 순간의 최근 이력만 간다.
// - 모든 값에 버전(v)을 둔다. 구조가 다르면 읽지 않고 버린다.
// - 대화에는 끝난 주고받기(내 메시지 + 다 받은 답변)만 넣는다. 받다가 끊긴 답변은 넣지 않는다(P11).
// 위쪽은 순수 함수(테스트 대상), 아래쪽은 브라우저 저장소를 다루는 얇은 껍데기다.
import type { PersonaId } from "./content";
import { STORAGE_KEYS, notifyStorageChange, readRaw, removeRaw, writeRaw, type StorageKey } from "./storage";

/** 상담사 id. 화면 순서는 data/counselors.json (테스트가 둘이 같은지 본다) */
export const PERSONA_IDS: readonly PersonaId[] = ["career", "relationship", "growth"];

export function isPersonaId(value: unknown): value is PersonaId {
  return (PERSONA_IDS as readonly unknown[]).includes(value);
}

/** 상대 유형을 받는 상담사 (하랑) */
export const PARTNER_PERSONA: PersonaId = "relationship";

const THREAD_KEYS: Record<PersonaId, StorageKey> = {
  career: STORAGE_KEYS.chatCareer,
  relationship: STORAGE_KEYS.chatRelationship,
  growth: STORAGE_KEYS.chatGrowth,
};

export function threadKey(personaId: PersonaId): StorageKey {
  return THREAD_KEYS[personaId];
}

const THREAD_VERSION = 1;
const CONSENT_VERSION = 1;
const DEVICE_VERSION = 1;

const TYPE_CODE = /^[EI][SN][TF][JP]$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export interface StoredMessage {
  role: "user" | "assistant";
  content: string;
  /** 답변에만: 이 답변 아래에 위기 안내 카드를 띄운다 */
  crisis?: true;
  /** ISO 8601 */
  at: string;
}

export interface ChatThread {
  /** 내 메시지 → 답변 순서의 짝. 오래된 것부터 */
  messages: StoredMessage[];
  /** 하랑 대화에만 */
  partnerTypeCode?: string;
}

export const EMPTY_THREAD: ChatThread = { messages: [] };

export type ThreadRead = { status: "none" } | { status: "ok"; thread: ChatThread } | { status: "invalid" };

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

function readMessage(value: unknown, index: number): StoredMessage | null {
  if (!isRecord(value)) return null;
  const { role, content, crisis, at } = value;
  // 짝이 맞아야 한다: 짝수 번째는 내 메시지, 홀수 번째는 답변
  const expected = index % 2 === 0 ? "user" : "assistant";
  if (role !== expected) return null;
  if (typeof content !== "string" || content.length === 0 || typeof at !== "string") return null;
  if (crisis !== undefined && (crisis !== true || expected !== "assistant")) return null;
  return { role: expected, content, ...(crisis === true && { crisis }), at };
}

/** 저장된 대화를 읽는다 */
export function readThread(raw: string | null, personaId: PersonaId): ThreadRead {
  const data = parse(raw);
  if (data === undefined) return { status: "none" };
  if (!isRecord(data) || data.v !== THREAD_VERSION || !Array.isArray(data.messages)) return { status: "invalid" };
  if (data.messages.length % 2 !== 0) return { status: "invalid" };
  const messages: StoredMessage[] = [];
  for (const [index, item] of data.messages.entries()) {
    const message = readMessage(item, index);
    if (!message) return { status: "invalid" };
    messages.push(message);
  }
  const { partnerTypeCode } = data;
  if (partnerTypeCode === undefined) return { status: "ok", thread: { messages } };
  if (personaId !== PARTNER_PERSONA || typeof partnerTypeCode !== "string" || !TYPE_CODE.test(partnerTypeCode)) {
    return { status: "invalid" };
  }
  return { status: "ok", thread: { messages, partnerTypeCode } };
}

export function serializeThread(thread: ChatThread): string {
  return JSON.stringify({
    v: THREAD_VERSION,
    messages: thread.messages,
    ...(thread.partnerTypeCode !== undefined && { partnerTypeCode: thread.partnerTypeCode }),
  });
}

/** 끝난 주고받기 한 번을 대화 끝에 붙인다 */
export function appendExchange(
  thread: ChatThread,
  exchange: { message: string; reply: string; crisis: boolean; at: string },
): ChatThread {
  return {
    ...(thread.partnerTypeCode !== undefined && { partnerTypeCode: thread.partnerTypeCode }),
    messages: [
      ...thread.messages,
      { role: "user", content: exchange.message, at: exchange.at },
      { role: "assistant", content: exchange.reply, ...(exchange.crisis && { crisis: true as const }), at: exchange.at },
    ],
  };
}

/** 상대 유형을 정하거나(유형 코드) 지운다(null) */
export function withPartner(thread: ChatThread, partnerTypeCode: string | null): ChatThread {
  return partnerTypeCode === null ? { messages: thread.messages } : { messages: thread.messages, partnerTypeCode };
}

export interface HistoryLimits {
  /** 서버로 보내는 이력의 최대 개수 (data/chat-limits.json history.maxMessages) */
  maxMessages: number;
  /** 이력 한 개의 최대 글자 수 (history.maxCharsPerMessage) */
  maxCharsPerMessage: number;
}

/** 글자 수(UTF-16 단위)에 맞춰 자른다. 한 글자(대리 쌍)의 가운데에서는 자르지 않는다 */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const code = text.charCodeAt(max - 1);
  return text.slice(0, code >= 0xd800 && code <= 0xdbff ? max - 1 : max);
}

/**
 * 서버로 보낼 이력: 최근 것만, 짝을 맞춰서. 기기에는 전부 남는다.
 * 서버는 한 개가 최대 글자 수를 넘는 이력을 거절하므로(400) 긴 답변은 앞부분만 보낸다.
 */
export function toHistory(
  messages: readonly StoredMessage[],
  limits: HistoryLimits,
): { role: "user" | "assistant"; content: string }[] {
  const count = Math.min(messages.length, limits.maxMessages - (limits.maxMessages % 2));
  return messages
    .slice(messages.length - count)
    .map(({ role, content }) => ({ role, content: clip(content, limits.maxCharsPerMessage) }));
}

export type AgeGroup = "14plus" | "under14";

export interface ChatConsent {
  ageGroup: AgeGroup;
  at: string;
}

export type ConsentRead = { status: "none" } | { status: "ok"; consent: ChatConsent } | { status: "invalid" };

/** 만 14세 확인 (기기당 한 번) */
export function readConsent(raw: string | null): ConsentRead {
  const data = parse(raw);
  if (data === undefined) return { status: "none" };
  if (!isRecord(data) || data.v !== CONSENT_VERSION) return { status: "invalid" };
  const { ageGroup, at } = data;
  if ((ageGroup !== "14plus" && ageGroup !== "under14") || typeof at !== "string") return { status: "invalid" };
  return { status: "ok", consent: { ageGroup, at } };
}

export function serializeConsent(consent: ChatConsent): string {
  return JSON.stringify({ v: CONSENT_VERSION, ...consent });
}

/** 저장된 기기 id. 없거나 읽을 수 없으면 null */
export function readDeviceId(raw: string | null): string | null {
  const data = parse(raw);
  if (!isRecord(data) || data.v !== DEVICE_VERSION || typeof data.id !== "string") return null;
  return UUID.test(data.id) ? data.id : null;
}

export function serializeDeviceId(id: string): string {
  return JSON.stringify({ v: DEVICE_VERSION, id });
}

/** 무작위 바이트 16개로 UUID v4 를 만든다 (crypto.randomUUID 는 https · localhost 에서만 있다) */
export function uuidFromBytes(bytes: Uint8Array): string {
  if (bytes.length !== 16) throw new Error("바이트 16개가 필요하다");
  const b = Uint8Array.from(bytes);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const hex = [...b].map((n) => n.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// ── 브라우저 저장소 ─────────────────────────────────────────────────────────

/** 대화를 읽는다. 읽을 수 없는 값은 이때 지운다 */
export function loadThread(personaId: PersonaId): ChatThread {
  const key = threadKey(personaId);
  const read = readThread(readRaw(key), personaId);
  if (read.status === "invalid") removeRaw(key);
  return read.status === "ok" ? read.thread : EMPTY_THREAD;
}

/** 저장하지 못하면 false (저장 공간 부족 등). 화면의 대화는 그대로 두고 알린다 */
export function saveThread(personaId: PersonaId, thread: ChatThread): boolean {
  return writeRaw(threadKey(personaId), serializeThread(thread));
}

/** [대화 지우기]: 그 상담사와의 대화와 상대 유형을 지운다 */
export function clearThread(personaId: PersonaId): void {
  removeRaw(threadKey(personaId));
}

// 저장소를 쓸 수 없는 환경(사생활 보호 모드 등)에서는 이 탭이 열려 있는 동안만 기억한다.
let memoryConsent: ChatConsent | null = null;
let memoryDeviceId: string | null = null;

export function loadConsent(): ChatConsent | null {
  const read = readConsent(readRaw(STORAGE_KEYS.chatConsent));
  if (read.status === "invalid") removeRaw(STORAGE_KEYS.chatConsent);
  return read.status === "ok" ? read.consent : memoryConsent;
}

/**
 * 만 14세 확인을 기억한다. 만 14세 미만을 고른 기기는 다시 고를 수 없다(user_flow_spec §16 10번).
 * 돌려주는 값은 지금 이 기기에 적용되는 확인이다.
 */
export function saveConsent(ageGroup: AgeGroup, at: string = new Date().toISOString()): ChatConsent {
  const current = loadConsent();
  if (current?.ageGroup === "under14") return current;
  const consent = { ageGroup, at };
  memoryConsent = consent;
  // 저장하지 못했으면(사생활 보호 모드 등) 메모리 값으로 화면을 다시 그리게 알린다
  if (!writeRaw(STORAGE_KEYS.chatConsent, serializeConsent(consent))) notifyStorageChange();
  return consent;
}

/**
 * 지금 이 기기의 만 14세 확인. 읽기만 하고 저장소를 고치지 않는다(화면이 그리는 중에 읽는다).
 * 확인 전이면 null
 */
export function currentAgeGroup(): AgeGroup | null {
  const read = readConsent(readRaw(STORAGE_KEYS.chatConsent));
  return read.status === "ok" ? read.consent.ageGroup : (memoryConsent?.ageGroup ?? null);
}

/** 익명 기기 id (X-Device-Id). 없으면 만들어 저장한다. 사용 한도를 세는 데만 쓴다 */
export function getDeviceId(): string {
  const stored = readDeviceId(readRaw(STORAGE_KEYS.deviceId));
  if (stored) return stored;
  if (!memoryDeviceId) memoryDeviceId = uuidFromBytes(crypto.getRandomValues(new Uint8Array(16)));
  writeRaw(STORAGE_KEYS.deviceId, serializeDeviceId(memoryDeviceId));
  return memoryDeviceId;
}
