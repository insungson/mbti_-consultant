"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { typePath } from "@/lib/resultView";
import { useStoredResult } from "@/lib/useStoredResult";

/**
 * /result/[code] 는 '내 결과' 화면이다. 이 기기의 결과가 그 유형이 아니면(결과가 없거나 다른 유형)
 * 같은 유형의 공개 페이지로 옮긴다 — 주소창의 주소를 복사해 보낸 경우에도 받은 사람은 유형 리포트를 본다.
 */
export function ResultGuard({ typeCode }: { typeCode: string }) {
  const router = useRouter();
  const { ready, result } = useStoredResult();
  const mismatch = ready && result?.typeCode !== typeCode;

  useEffect(() => {
    if (mismatch) router.replace(typePath(typeCode));
  }, [mismatch, router, typeCode]);

  return null;
}
