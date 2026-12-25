import type { Metadata } from "next";
import { ResultRedirect } from "@/components/report/ResultRedirect";
import { flowCopy } from "@/lib/content";

// 내 결과: 기기에 저장된 결과를 읽어 /result/[code] 로 보낸다. 결과가 없으면 랜딩으로 (user_flow_spec §3)
export const metadata: Metadata = { title: flowCopy.nav.result, robots: { index: false } };

export default function ResultPage() {
  return <ResultRedirect />;
}
