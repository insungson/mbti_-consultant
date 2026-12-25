"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { PersonaId } from "@/lib/content";
import type { ReportSectionId } from "@/lib/reportSections";
import { track } from "@/lib/track";

/**
 * 리포트에서 상담으로 가는 링크. 어느 섹션에서 눌렀는지 남긴다(user_flow_spec §12).
 * 지금은 상담 허브(/chat, 자리 표시)로 간다. 2단계에서 그 상담사의 대화 화면으로 바꾼다.
 */
export function ChatCtaLink({
  personaId,
  sectionId,
  className,
  children,
}: {
  personaId: PersonaId;
  sectionId: ReportSectionId;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link href="/chat" className={className} onClick={() => track("chat_cta_click", { personaId, sectionId })}>
      {children}
    </Link>
  );
}
