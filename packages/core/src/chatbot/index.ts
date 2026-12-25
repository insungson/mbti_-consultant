// 챗봇 진입점: 데이터 로딩 + 프롬프트 조립 + 폴백 호출을 한 번에.
// 서버 전용(파일시스템·API 키 사용). Next.js Route Handler / Server Action 에서 호출.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildMessages, getStarterQuestions } from "./buildPrompt";
import {
  ProviderError,
  chatWithFailover,
  requiredEnvNames,
  streamWithFailover,
  type StreamOptions,
} from "./providerChain";
import { buildCrisisFallback, detectCrisis } from "./safety";
import type {
  AdviceEvent,
  ChatMessage,
  ChatResult,
  ChatbotPrompts,
  ProvidersFile,
  SafetyResult,
  TypeProfile,
} from "./types";

/**
 * data 디렉터리 경로. 저장소 루트의 data/ 를 이 파일 위치에서 찾는다
 * (어느 폴더에서 실행하든 같다). 환경변수로 바꿀 수 있다.
 */
const DATA_DIR =
  process.env.MBTI_DATA_DIR ?? fileURLToPath(new URL("../../../../data", import.meta.url));

async function loadJson<T>(file: string): Promise<T> {
  const raw = await readFile(join(DATA_DIR, file), "utf-8");
  return JSON.parse(raw) as T;
}

// 데이터는 프로세스 수명 동안 캐시(정적 JSON이므로 안전).
let _prompts: ChatbotPrompts | null = null;
let _providers: ProvidersFile | null = null;
let _profiles: Record<string, TypeProfile> | null = null;
let _compat: { matrix: Record<string, Record<string, unknown>> } | null = null;

async function getPrompts(): Promise<ChatbotPrompts> {
  return (_prompts ??= await loadJson<ChatbotPrompts>("chatbot-prompts.json"));
}
async function getProviders(): Promise<ProvidersFile> {
  return (_providers ??= await loadJson<ProvidersFile>("ai-providers.json"));
}
async function getProfiles(): Promise<Record<string, TypeProfile>> {
  if (!_profiles) {
    const file = await loadJson<{ profiles: Record<string, TypeProfile> }>("profiles.json");
    _profiles = file.profiles;
  }
  return _profiles;
}
async function getCompatibility() {
  return (_compat ??= await loadJson<{ matrix: Record<string, Record<string, unknown>> }>(
    "compatibility.json"
  ));
}

export interface GetAdviceInput {
  /** "growth" | "relationship" | "career" */
  personaId: string;
  /** 검사로 판별된 사용자 유형 코드 (예: "INTJ") */
  typeCode: string;
  /** 사용자의 이번 질문 */
  userMessage: string;
  /** 이전 대화 (system 제외) */
  history?: ChatMessage[];
  /** 관계 상담 시 상대 유형(선택) → 궁합 컨텍스트 주입 */
  partnerTypeCode?: string;
}

/** 입력이 틀렸다(없는 상담사 · 유형). 제공자를 부르기 전에 난다 */
export class AdviceInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AdviceInputError";
  }
}

/** 제공자에게 보낼 준비가 끝난 상담 요청 */
export interface PreparedAdvice {
  personaId: string;
  /** [system, ...history, user] */
  messages: ChatMessage[];
  safety: SafetyResult;
  promptVersion: string;
  /** 위기 감지 + 모든 제공자 실패 때 내보낼 고정 문구. 위기가 아니면 없다 */
  crisisFallback?: string;
}

/**
 * 프롬프트를 조립하고 위기 키워드를 검사한다. 제공자는 부르지 않는다.
 * getAdvice()(한 번에 받기)와 streamAdvice()(스트리밍)가 같이 쓴다. 평가 스크립트도 같은 buildMessages() 를 쓴다.
 */
export async function prepareAdvice(input: GetAdviceInput): Promise<PreparedAdvice> {
  const { personaId, typeCode, userMessage, history = [], partnerTypeCode } = input;

  const [prompts, profiles] = await Promise.all([getPrompts(), getProfiles()]);

  const profile = profiles[typeCode];
  if (!profile) throw new AdviceInputError(`알 수 없는 유형 코드: ${typeCode}`);

  const persona = prompts.personas[personaId];
  if (!persona) throw new AdviceInputError(`알 수 없는 페르소나 id: ${personaId}`);

  // 관계 페르소나 + 상대 유형 지정 시 궁합 데이터를 추가 컨텍스트로.
  let extraContext: string | undefined;
  if (persona.needsCompatibility && partnerTypeCode) {
    const compat = await getCompatibility();
    const cell = compat.matrix?.[typeCode]?.[partnerTypeCode];
    if (cell) {
      extraContext = `사용자(${typeCode})와 상대(${partnerTypeCode})의 궁합 데이터:\n${JSON.stringify(
        cell,
        null,
        2
      )}`;
    }
  }

  // 코드 레벨 안전망: 프롬프트 지시와 별개로 위기 키워드를 직접 검사한다.
  const protocol = prompts.shared.crisisProtocol;
  const matched = protocol ? detectCrisis(userMessage, protocol.keywords) : [];
  const crisis = matched.length > 0;
  const safety: SafetyResult = { crisis, matched, resources: crisis && protocol ? protocol.resources : [] };

  const messages = buildMessages({
    prompts,
    personaId,
    profile,
    history,
    userMessage,
    extraContext,
    crisisDetected: crisis,
  });

  return {
    personaId,
    messages,
    safety,
    promptVersion: typeof prompts._meta.version === "string" ? prompts._meta.version : "",
    crisisFallback: crisis && protocol ? buildCrisisFallback(protocol) : undefined,
  };
}

/**
 * 메인 진입점: 유형 프로필을 컨텍스트로 주입해 페르소나 챗봇 답변을 생성한다(한 번에 받기).
 * 위기 키워드가 감지되면 result.safety 로 알리고, 모든 제공자가 실패해도 고정 안내 문구를 반환한다.
 */
export async function getAdvice(input: GetAdviceInput): Promise<ChatResult> {
  const [prepared, providers] = await Promise.all([prepareAdvice(input), getProviders()]);
  const { safety, promptVersion } = prepared;

  try {
    const result = await chatWithFailover(prepared.messages, providers);
    return { ...result, safety, promptVersion };
  } catch (e) {
    // 위기 상황에서는 오류로 끝내지 않고 고정 안내 문구와 상담 자원을 반드시 돌려준다.
    if (prepared.crisisFallback) {
      return {
        content: prepared.crisisFallback,
        providerId: "fallback",
        model: "none",
        attempts: [],
        safety,
        promptVersion,
      };
    }
    throw e;
  }
}

export interface StreamAdviceOptions extends StreamOptions {
  /** 테스트에서 제공자 설정을 바꿔 끼운다. 기본은 data/ai-providers.json */
  providers?: ProvidersFile;
}

/**
 * 스트리밍 상담. delta 가 이어지다 done 또는 error 하나로 끝난다. 예외를 던지지 않는다.
 * 위기 메시지인데 글자가 나가기 전에 모든 제공자가 실패하면 고정 안내 문구를 답으로 보낸다
 * (providerId "fallback"). 글자가 나간 뒤에 끊기면 error 이고, safety 는 그대로 실려 간다.
 */
export async function* streamAdvice(
  prepared: PreparedAdvice,
  opts: StreamAdviceOptions = {}
): AsyncGenerator<AdviceEvent> {
  const { safety, promptVersion } = prepared;
  const providers = opts.providers ?? (await getProviders());

  try {
    for await (const event of streamWithFailover(prepared.messages, providers, opts)) {
      if (event.type === "delta") {
        yield event;
      } else {
        yield {
          type: "done",
          providerId: event.providerId,
          model: event.model,
          finishReason: event.finishReason,
          usage: event.usage,
          safety,
          promptVersion,
        };
      }
    }
  } catch (error) {
    if (!(error instanceof ProviderError)) throw error;
    if (error.aborted) {
      yield { type: "error", reason: "aborted", started: error.started, attempts: error.attempts, safety, promptVersion };
      return;
    }
    if (!error.started && prepared.crisisFallback) {
      yield { type: "delta", text: prepared.crisisFallback };
      yield {
        type: "done",
        providerId: "fallback",
        model: "none",
        finishReason: "stop",
        attempts: error.attempts,
        safety,
        promptVersion,
      };
      return;
    }
    yield {
      type: "error",
      reason: "provider_unavailable",
      started: error.started,
      attempts: error.attempts,
      safety,
      promptVersion,
    };
  }
}

/** 켜 둔 제공자를 부르는 데 필요한 환경변수 이름 (서버가 시작할 때 확인한다) */
export async function listRequiredEnv(): Promise<string[]> {
  return requiredEnvNames(await getProviders());
}

/** 지금 쓰는 상담 프롬프트 버전 (chatbot-prompts.json _meta.version) */
export async function getPromptVersion(): Promise<string> {
  const version = (await getPrompts())._meta.version;
  if (typeof version !== "string") throw new Error("chatbot-prompts.json 에 _meta.version 이 없습니다");
  return version;
}

/** 페르소나 진입 시 보여줄 추천 질문 목록 */
export async function listStarterQuestions(personaId: string): Promise<string[]> {
  const prompts = await getPrompts();
  return getStarterQuestions(prompts, personaId);
}

/** 사용 가능한 페르소나 메타(이름·라벨·담당 범위·인사말) 목록 — 상담 허브·대화 헤더 구성용 */
export async function listPersonas(): Promise<
  { id: string; personaName: string; label: string; role: string; scope?: string; greeting?: string }[]
> {
  const prompts = await getPrompts();
  return Object.values(prompts.personas).map((p) => ({
    id: p.id,
    personaName: p.personaName,
    label: p.label,
    role: p.role,
    scope: p.scope,
    greeting: p.greeting,
  }));
}

export { buildMessages, chatWithFailover, detectCrisis };
export type { GetAdviceInput as _GetAdviceInput };
export type { AdviceEvent, ChatMessage, CrisisResource, ProviderAttempt, ProvidersFile, SafetyResult } from "./types";
