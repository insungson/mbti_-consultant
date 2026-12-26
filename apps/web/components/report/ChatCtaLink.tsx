"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { chatPath } from "@/lib/chatEntry";
import type { PersonaId } from "@/lib/content";
import type { ReportSectionId } from "@/lib/reportSections";
import { track } from "@/lib/track";

/**
 * 리포트에서 상담으로 가는 링크 (user_flow_spec §8). 어느 섹션에서 눌렀는지 남긴다(§12).
 * 주소에는 추천 질문 번호와 상대 유형 코드만 싣는다(stage2_plan.md P12):
 * - 섹션 끝의 상담 카드: 그 상담사 + 입력창에 채워 둘 추천 질문 번호
 * - 리포트 끝의 상담사 카드: 그 상담사만
 * - 궁합 미리보기 카드: 관계 상담사 + 그 카드의 유형을 상대 유형으로
 */
export function ChatCtaLink({
  personaId,
  sectionId,
  starterIndex,
  partnerTypeCode,
  className,
  children,
}: {
  personaId: PersonaId;
  sectionId: ReportSectionId;
  starterIndex?: number;
  partnerTypeCode?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={chatPath(personaId, { starterIndex, partnerTypeCode })}
      className={className}
      onClick={() => track("chat_cta_click", { personaId, sectionId })}
    >
      {children}
    </Link>
  );
}
