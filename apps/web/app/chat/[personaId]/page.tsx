import scoringJson from "@data/scoring.json";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChatEntry } from "@/components/chat/ChatEntry";
import {
  CHAT_DISCLAIMER,
  CHAT_LIMITS,
  CRISIS_RESOURCES,
  LOCAL_SAFETY,
  TURNSTILE_SITE_KEY,
  findResource,
  getPersonaDisplay,
} from "@/lib/chatDisplay";
import { PERSONA_IDS, isPersonaId } from "@/lib/chatStorage";
import { flowCopy } from "@/lib/content";
import { counselorOf } from "@/lib/reportSections";
import { NO_INDEX } from "@/lib/site";

// 상담사와의 대화 (user_flow_spec §8 ~ §10). 상담사 셋을 미리 만들어 둔다.
// 주소 뒤의 값(?starter= · ?partner=)과 기기에 저장된 값은 브라우저에서 읽는다 — 화면 자체는 누구에게나 같다.
// 인사말 · 추천 질문 · 면책 · 상담 자원 · 위기 키워드 · 길이 제한은 여기(서버 컴포넌트)서 읽어 속성으로 내려 준다.
// 상담 자원과 위기 키워드가 화면과 함께 와 있으므로, 서버에 닿지 못해도 위기 안내 카드와 [도움받을 곳]은 뜬다.
// 이 화면은 통째로 주소의 값(상담사)에 달려 있어, 링크끼리 나눠 쓸 화면 틀이 없다.
// 그래서 "이동이 바로 그려지는지" 검사에서 뺀다(개발 서버의 안내만 끈다). 화면은 그대로 미리 만들어진다.
export const instant = false;

export function generateStaticParams() {
  return PERSONA_IDS.map((personaId) => ({ personaId }));
}

export async function generateMetadata({ params }: PageProps<"/chat/[personaId]">): Promise<Metadata> {
  const { personaId } = await params;
  if (!isPersonaId(personaId)) return {};
  const { name, label } = counselorOf(personaId);
  // 대화 화면은 사람마다 내용이 달라 검색에 올릴 것이 없다
  return { title: `${name} · ${label}`, robots: NO_INDEX };
}

export default async function ChatPersonaPage({ params }: PageProps<"/chat/[personaId]">) {
  const { personaId } = await params;
  // 상담사 셋이 아닌 주소는 proxy.ts 가 먼저 거른다. 여기는 마지막 확인이다
  if (!isPersonaId(personaId)) notFound();
  const { greeting, starterQuestions } = getPersonaDisplay(personaId);
  return (
    <ChatEntry
      counselor={counselorOf(personaId)}
      greeting={greeting}
      starterQuestions={starterQuestions}
      disclaimer={CHAT_DISCLAIMER}
      resources={CRISIS_RESOURCES}
      crisisKeywords={[...LOCAL_SAFETY.keywords]}
      limits={CHAT_LIMITS}
      siteKey={TURNSTILE_SITE_KEY}
      youth={findResource(flowCopy.under14.resourceName) ?? null}
      scoringVersion={scoringJson._meta.version}
    />
  );
}
