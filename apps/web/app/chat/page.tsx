import type { Metadata } from "next";
import { AppHeader } from "@/components/AppHeader";
import { ComingSoon } from "@/components/ComingSoon";
import { TabBar } from "@/components/TabBar";
import { flowCopy } from "@/lib/content";

// 자리 표시. 상담 화면과 API는 2단계(docs/plan/stage1_plan.md §0)
export const metadata: Metadata = { title: flowCopy.nav.chat };

export default function ChatPage() {
  return (
    <>
      <AppHeader />
      <ComingSoon title={flowCopy.nav.chat} />
      <TabBar current="chat" />
    </>
  );
}
