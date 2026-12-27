import type { Metadata } from "next";
import { AppHeader } from "@/components/AppHeader";
import { ComingSoon } from "@/components/ComingSoon";
import { flowCopy } from "@/lib/content";
import { NO_INDEX } from "@/lib/site";

// 자리 표시. 본문과 법률 검토는 3단계(docs/plan/user_flow_spec.md §15)
// 본문이 들어올 때까지 검색에서 뺀다(3-5 에서 다시 정한다)
export const metadata: Metadata = { title: flowCopy.landing.privacyLink, robots: NO_INDEX };

export default function PrivacyPage() {
  return (
    <>
      <AppHeader />
      <ComingSoon title={flowCopy.landing.privacyLink} />
    </>
  );
}
