import scoringJson from "@data/scoring.json";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChatEntry } from "@/components/chat/ChatEntry";
import { findResource, getPersonaDisplay } from "@/lib/chatDisplay";
import { PERSONA_IDS, isPersonaId } from "@/lib/chatStorage";
import { flowCopy } from "@/lib/content";
import { counselorOf } from "@/lib/reportSections";

// 상담사와의 대화 (user_flow_spec §8 ~ §10). 상담사 셋을 미리 만들어 둔다.
// 주소 뒤의 값(?starter= · ?partner=)과 기기에 저장된 값은 브라우저에서 읽는다 — 화면 자체는 누구에게나 같다.
// 인사말 · 추천 질문 · 청소년상담 연락처는 여기(서버 컴포넌트)서 읽어 속성으로 내려 준다.
export function generateStaticParams() {
  return PERSONA_IDS.map((personaId) => ({ personaId }));
}

export async function generateMetadata({ params }: PageProps<"/chat/[personaId]">): Promise<Metadata> {
  const { personaId } = await params;
  if (!isPersonaId(personaId)) return {};
  const { name, label } = counselorOf(personaId);
  // 대화 화면은 사람마다 내용이 달라 검색에 올릴 것이 없다
  return { title: `${name} · ${label}`, robots: { index: false } };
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
      youth={findResource(flowCopy.under14.resourceName) ?? null}
      scoringVersion={scoringJson._meta.version}
    />
  );
}
