"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { resultPath } from "@/lib/resultView";
import { useStoredResult } from "@/lib/useStoredResult";

/** /result: 기기에 저장된 결과의 리포트로 보낸다. 결과가 없으면 랜딩으로 (user_flow_spec §3) */
export function ResultRedirect() {
  const router = useRouter();
  const { ready, result } = useStoredResult();
  const destination = !ready ? null : result ? resultPath(result.typeCode) : "/";

  useEffect(() => {
    if (destination) router.replace(destination);
  }, [destination, router]);

  return <main className="flex-1" aria-busy="true" />;
}
