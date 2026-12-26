// 상담 화면용 데이터를 읽는 한 곳 (data/chat-display.json · data/chat-limits.json).
// **서버 컴포넌트에서만 읽고, 브라우저 쪽 컴포넌트에는 속성으로 내려 준다.**
// 이 파일을 브라우저 쪽 컴포넌트가 직접 읽으면 세 상담사의 인사말 · 추천 질문과 한도 정책 메모가
// 묶음에 통째로 들어간다(빌드 뒤 scripts/check_client_bundle.ts 가 인사말로 잡는다).
// 원본은 상담 프롬프트 파일이고, 웹은 거기서 뽑아 만든 이 파일만 읽는다(stage2_plan.md P5).
import chatDisplayJson from "@data/chat-display.json";
import chatLimitsJson from "@data/chat-limits.json";
import type { HubCard } from "./chatEntry";
import type { HistoryLimits } from "./chatStorage";
import type { CrisisResource, LocalSafety } from "./chatSafety";
import { COUNSELORS, flowCopy, reportSections, type PersonaId } from "./content";
import { TURNSTILE_TEST_SITE_KEY } from "./turnstile";

/**
 * 봇 확인(Turnstile) 사이트 키. 공개해도 되는 값이라 빌드할 때 환경변수로 넣는다.
 * 없으면 Cloudflare 시험용 키(언제나 통과)를 쓴다 — 개발용이다. 운영 API 는 시험용 키를 받지 않으므로
 * 실제 키 없이 올리면 상담이 열리지 않는다(막는 쪽으로 실패한다). 실제 키는 3단계에 넣는다.
 */
export const TURNSTILE_SITE_KEY: string = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || TURNSTILE_TEST_SITE_KEY;

const personas = chatDisplayJson.personas as Record<PersonaId, { greeting: string; starterQuestions: string[] }>;

/** 상담 자원 전체 ([도움받을 곳] · 위기 안내 카드). API 가 멈춰도 뜬다 */
export const CRISIS_RESOURCES: CrisisResource[] = chatDisplayJson.crisis.resources;

/** 브라우저 쪽 위기 감지에 넘길 것 */
export const LOCAL_SAFETY: LocalSafety = {
  keywords: chatDisplayJson.crisis.keywords,
  resources: CRISIS_RESOURCES,
};

/** 대화 화면 헤더 아래의 면책 한 줄 */
export const CHAT_DISCLAIMER: string = chatDisplayJson.disclaimer;

export interface ChatLimitsForScreen {
  /** 메시지 최대 글자 수 ("{max}자까지") */
  maxChars: number;
  history: HistoryLimits;
}

/** 화면이 지켜야 하는 길이 · 이력 제한. 서버와 같은 파일에서 읽는다(P6) */
export const CHAT_LIMITS: ChatLimitsForScreen = {
  maxChars: chatLimitsJson.message.maxChars,
  history: {
    maxMessages: chatLimitsJson.history.maxMessages,
    maxCharsPerMessage: chatLimitsJson.history.maxCharsPerMessage,
  },
};

export interface PersonaDisplay {
  /** 첫 말풍선. {nickname} 자리는 화면이 꽃 이름으로 채운다(꽃 이름은 화면에만 쓴다) */
  greeting: string;
  starterQuestions: string[];
}

export function getPersonaDisplay(personaId: PersonaId): PersonaDisplay {
  return personas[personaId];
}

/** 이름으로 자원 하나를 찾는다 (만 14세 미만 화면의 청소년상담). 없으면 undefined */
export function findResource(name: string): CrisisResource | undefined {
  return CRISIS_RESOURCES.find((resource) => resource.name === name);
}

/**
 * 상담 허브의 카드 세 장 (design_spec §5.7): 이름 · 라벨 · 담당 범위 한 줄 · 추천 질문 하나.
 * 담당 범위는 리포트 끝의 상담 카드와 같은 문장을 쓰고, 보여 줄 추천 질문은 flow-copy.json 이 번호로 정한다.
 */
export function getHubCards(): HubCard[] {
  const starterIndex = flowCopy.chatHub.starterIndex as Record<PersonaId, number>;
  return COUNSELORS.map((counselor) => {
    const summary = reportSections.finalCta.cards.find((card) => card.personaId === counselor.id)?.summary;
    const starter = personas[counselor.id].starterQuestions[starterIndex[counselor.id]];
    if (summary === undefined || starter === undefined) throw new Error(`상담 허브 카드를 만들 수 없다: ${counselor.id}`);
    return { ...counselor, summary, starter };
  });
}
