import type { Metadata } from "next";
import { AppHeader } from "@/components/AppHeader";
import { ComingSoon } from "@/components/ComingSoon";
import { TabBar } from "@/components/TabBar";
import { flowCopy } from "@/lib/content";

// 자리 표시. 리포트는 1-5에서 만든다(docs/plan/stage1_plan.md)
export const metadata: Metadata = { title: flowCopy.nav.result };

export default function ResultPage() {
  return (
    <>
      <AppHeader />
      <ComingSoon title={flowCopy.nav.result} />
      <TabBar current="result" />
    </>
  );
}
