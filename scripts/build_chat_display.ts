// data/chatbot-prompts.json 에서 화면에 필요한 것만 뽑아 data/chat-display.json 을 만든다 (docs/plan/stage2_plan.md P5).
// 웹은 상담 프롬프트 파일을 읽지 않는다. 인사말 · 추천 질문 · 면책 · 상담 자원 · 위기 키워드만 이 파일로 받는다.
//
//   bun scripts/build_chat_display.ts           data/chat-display.json 을 다시 만든다
//   bun scripts/build_chat_display.ts --check   커밋한 파일이 원본에서 만든 것과 같은지만 본다(다르면 종료 코드 1)
//
// 프롬프트 파일에서 인사말 · 추천 질문 · 면책 · 상담 자원 · 위기 키워드를 고쳤으면 이 스크립트를 다시 돌린다.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** 이 파일의 모양이 바뀌면 올린다 */
export const CHAT_DISPLAY_VERSION = "1.0.0";

interface ResourceAction {
  type: string;
  value: string;
  label: string;
}

interface CrisisResource {
  name: string;
  contact: string;
  use: string;
  audience?: string;
  hours?: string;
  actions?: ResourceAction[];
}

/** 프롬프트 파일에서 읽는 칸만 적는다 */
export interface PromptsSource {
  _meta: { version: string };
  shared: {
    disclaimer: string;
    crisisProtocol: { keywords: string[]; resources: CrisisResource[]; resourcesVerifiedAt: string };
  };
  personas: Record<string, { greeting?: string; starterQuestions?: string[] }>;
}

export interface ChatDisplay {
  _meta: { version: string; sourceVersion: string; description: string; source: string };
  disclaimer: string;
  crisis: { keywords: string[]; resources: CrisisResource[]; resourcesVerifiedAt: string };
  personas: Record<string, { greeting: string; starterQuestions: string[] }>;
}

/** 순수 함수. 프롬프트 본문(systemPrompt · 규칙 · 예시 대화)은 옮기지 않는다 */
export function buildChatDisplay(prompts: PromptsSource): ChatDisplay {
  const { crisisProtocol } = prompts.shared;
  return {
    _meta: {
      version: CHAT_DISPLAY_VERSION,
      sourceVersion: prompts._meta.version,
      description:
        "상담 화면에 보이는 것: 인사말 · 추천 질문 · 면책 · 상담 자원(바로 연결 정보 포함) · 위기 키워드. 웹은 이 파일만 읽고 상담 프롬프트 파일은 읽지 않는다.",
      source:
        "data/chatbot-prompts.json 에서 scripts/build_chat_display.ts 가 뽑아 만든다. 손으로 고치지 않는다. 원본을 고치면 `bun run chat-display` 로 다시 만든다(테스트가 둘이 같은지 본다).",
    },
    disclaimer: prompts.shared.disclaimer,
    crisis: {
      keywords: [...crisisProtocol.keywords],
      resources: crisisProtocol.resources.map(({ name, contact, use, audience, hours, actions }) => ({
        name,
        contact,
        use,
        ...(audience !== undefined && { audience }),
        ...(hours !== undefined && { hours }),
        ...(actions !== undefined && { actions: actions.map(({ type, value, label }) => ({ type, value, label })) }),
      })),
      resourcesVerifiedAt: crisisProtocol.resourcesVerifiedAt,
    },
    personas: Object.fromEntries(
      Object.entries(prompts.personas).map(([id, persona]) => {
        if (!persona.greeting || !persona.starterQuestions?.length) {
          throw new Error(`chatbot-prompts.json personas.${id}: greeting · starterQuestions 가 있어야 한다`);
        }
        return [id, { greeting: persona.greeting, starterQuestions: [...persona.starterQuestions] }];
      }),
    ),
  };
}

export function renderChatDisplay(display: ChatDisplay): string {
  return `${JSON.stringify(display, null, 2)}\n`;
}

if (import.meta.main) {
  const DATA = join(import.meta.dir, "..", "data");
  const target = join(DATA, "chat-display.json");
  const prompts = JSON.parse(readFileSync(join(DATA, "chatbot-prompts.json"), "utf-8")) as PromptsSource;
  const rendered = renderChatDisplay(buildChatDisplay(prompts));

  if (process.argv.includes("--check")) {
    let current = "";
    try {
      current = readFileSync(target, "utf-8");
    } catch {
      // 없으면 다른 것이다
    }
    if (current !== rendered) {
      console.error("[chat-display] data/chat-display.json 이 원본과 다르다. `bun run chat-display` 로 다시 만든다.");
      process.exit(1);
    }
    console.log(`[chat-display] 원본(프롬프트 v${prompts._meta.version})과 같다`);
  } else {
    writeFileSync(target, rendered);
    console.log(`[chat-display] 프롬프트 v${prompts._meta.version} → data/chat-display.json`);
  }
}
