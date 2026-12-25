import type { Metadata } from "next";
import { AppHeader } from "@/components/AppHeader";
import { ComingSoon } from "@/components/ComingSoon";
import { flowCopy } from "@/lib/content";

// 자리 표시. 본문과 법률 검토는 3단계(docs/plan/user_flow_spec.md §15)
export const metadata: Metadata = { title: flowCopy.landing.privacyLink };

export default function PrivacyPage() {
  return (
    <>
      <AppHeader />
      <ComingSoon title={flowCopy.landing.privacyLink} />
    </>
  );
}
