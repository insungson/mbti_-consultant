"use client";

import { useId } from "react";
import { ButtonLink } from "@/components/Button";
import { Card } from "@/components/Card";
import { reportSections } from "@/lib/content";
import { sectionMeta } from "@/lib/reportSections";
import { axisRows } from "@/lib/resultView";
import { useStoredResult } from "@/lib/useStoredResult";

/**
 * 나의 성향 스펙트럼 (report_spec §3.2, design_spec §5.4). 개인 수치는 기기 저장 값에만 있어서 브라우저에서 그린다.
 * - 검사 결과: 축마다 "내향형 72% / 외향형 28%" + 막대 + 설명 한 줄 (+ 경계 · 동점 안내)
 * - 직접 고른 유형: 수치가 없으므로 '검사로 확인해 보기' 카드
 */
export function AxesSection({ typeCode }: { typeCode: string }) {
  const headingId = useId();
  const { ready, result } = useStoredResult();
  const mine = result?.typeCode === typeCode ? result : null;

  // 읽기 전에는 자리만 잡아 둔다(아래 내용이 덜 밀리게). 다른 유형의 주소로 온 경우는 ResultGuard 가 옮긴다
  if (!ready || !mine) return <div data-section="axes" aria-busy={!ready} className="min-h-[300px]" />;

  if (!mine.axes) {
    const card = reportSections.selfSelectedAxesCard;
    return (
      <section data-section="axes" aria-labelledby={headingId}>
        <Card className="flex flex-col gap-3 p-5">
          <h2 id={headingId} className="type-section">
            {card.title}
          </h2>
          <p>{card.body}</p>
          <ButtonLink href="/test" size="inline">
            {card.button}
          </ButtonLink>
        </Card>
      </section>
    );
  }

  return (
    <section data-section="axes" aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="type-report-section">
        {sectionMeta("axes").title}
      </h2>
      <ul className="flex flex-col gap-4">
        {axisRows(mine.axes).map(({ axis, dominant, opposite, line, notes }) => (
          <li key={axis} className="flex flex-col gap-1.5">
            <p className="flex items-baseline justify-between gap-3">
              <span>
                {dominant.label} {dominant.percent}%
              </span>
              <span className="text-chat text-text-sub">
                {opposite.label} {opposite.percent}%
              </span>
            </p>
            {/* 위의 글이 같은 수치를 전하므로 막대는 장식이다 */}
            <span aria-hidden="true" className="block h-2 overflow-hidden rounded-pill bg-line">
              <span className="block h-full rounded-pill bg-primary" style={{ width: `${dominant.percent}%` }} />
            </span>
            <p className="text-small text-text-sub">{line}</p>
            {notes.map((note) => (
              <p key={note} className="rounded-card-small bg-primary-tint px-3 py-2 text-small">
                {note}
              </p>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}
