import type { Metadata } from "next";
import { ChatHub } from "@/components/chat/ChatHub";
import { findResource, getHubCards } from "@/lib/chatDisplay";
import { flowCopy } from "@/lib/content";
import { NO_INDEX } from "@/lib/site";

// 상담 허브 (design_spec §5.7). 미리 만들어 두는 화면이고 API 없이 뜬다.
// 카드의 추천 질문과 청소년상담 연락처는 여기(서버 컴포넌트)서 읽어 속성으로 내려 준다.
// 검색에는 올리지 않는다(stage3_plan.md P12)
export const metadata: Metadata = { title: flowCopy.nav.chat, description: flowCopy.landing.subline, robots: NO_INDEX };

export default function ChatHubPage() {
  return <ChatHub cards={getHubCards()} youth={findResource(flowCopy.under14.resourceName) ?? null} />;
}
