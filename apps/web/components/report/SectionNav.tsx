"use client";

import { useEffect, useRef, useState } from "react";
import { FlowerCircle } from "@/components/Flower";
import { getFlower } from "@/lib/content";
import { CHIP_NAV, type ReportSectionId } from "@/lib/reportSections";
import { track } from "@/lib/track";

/**
 * 스크롤하면 위에 붙는 줄: 작은 꽃 + "제비꽃 INFP" + 섹션 칩 [나 · 일 · 사랑 · 궁합 · 관계 · 성장] (design_spec §5.5).
 * 꽃 도감 카드가 화면 위로 지나간 뒤에 나타난다. 지금 읽는 묶음의 칩이 잎색이 된다.
 * 섹션은 id 대신 data-section 으로 찾는다 — 지나간 화면이 문서에 남아 있어 id 가 겹칠 수 있다.
 */
export function SectionNav({ typeCode }: { typeCode: string }) {
  const barRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [shown, setShown] = useState(false);
  const [current, setCurrent] = useState(CHIP_NAV.chips[0].id);
  const flower = getFlower(typeCode);

  function findSection(id: ReportSectionId): HTMLElement | null {
    return barRef.current?.closest("[data-report]")?.querySelector<HTMLElement>(`[data-section="${id}"]`) ?? null;
  }

  useEffect(() => {
    const bar = barRef.current;
    const root = bar?.closest("[data-report]");
    if (!bar || !root) return;
    const hero = root.querySelector("[data-report-hero]");
    let frame = 0;

    const update = () => {
      frame = 0;
      const line = bar.offsetHeight + 24;
      setShown(hero ? hero.getBoundingClientRect().bottom < bar.offsetHeight : false);
      let active = CHIP_NAV.chips[0].id;
      for (const chip of CHIP_NAV.chips) {
        // 화면에 없는 섹션(공개 페이지의 성향 스펙트럼)은 건너뛴다
        const first = chip.sections.map((id) => root.querySelector(`[data-section="${id}"]`)).find(Boolean);
        if (first && first.getBoundingClientRect().top <= line) active = chip.id;
      }
      setCurrent(active);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    // 섹션을 처음 봤을 때 한 번씩만 남긴다
    const seen = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const sectionId = (entry.target as HTMLElement).dataset.section;
          if (!entry.isIntersecting || !sectionId || seen.has(sectionId)) continue;
          seen.add(sectionId);
          track("report_section_view", { sectionId });
        }
      },
      { threshold: 0.25 }
    );
    root.querySelectorAll("[data-section]").forEach((section) => observer.observe(section));

    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  // 지금 칩이 가로로 가려져 있으면 보이게 한다
  useEffect(() => {
    const list = listRef.current;
    const chip = list?.querySelector<HTMLElement>("[aria-current]");
    if (!list || !chip) return;
    const left = chip.offsetLeft - list.offsetLeft;
    if (left < list.scrollLeft || left + chip.offsetWidth > list.scrollLeft + list.clientWidth) {
      list.scrollTo({ left: Math.max(0, left - 20) });
    }
  }, [current]);

  function go(chipIndex: number) {
    const chip = CHIP_NAV.chips[chipIndex];
    const target = chip.sections.map(findSection).find(Boolean);
    const bar = barRef.current;
    if (!target || !bar) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const top = chipIndex === 0 ? 0 : target.getBoundingClientRect().top + window.scrollY - bar.offsetHeight - 12;
    window.scrollTo({ top, behavior: reduceMotion ? "auto" : "smooth" });
  }

  return (
    // 높이 0인 줄을 위에 붙여 두고, 그 안의 막대만 보였다 숨겼다 한다
    <div className="sticky top-0 z-20 h-0">
      <div
        ref={barRef}
        inert={!shown}
        className={`absolute inset-x-0 top-0 flex flex-col gap-2 border-b border-line bg-bg pt-2.5 pb-2.5 transition-[translate,opacity] duration-200 ${
          shown ? "" : "invisible -translate-y-full opacity-0"
        }`}
      >
        <p className="flex items-center gap-2 px-gutter">
          <FlowerCircle typeCode={typeCode} size={36} decorative />
          <span className="font-display text-[17px] font-bold">{flower.name}</span>
          <span className="text-small text-text-sub">{typeCode}</span>
        </p>
        <nav aria-label={CHIP_NAV.label}>
          <ul ref={listRef} className="flex gap-1.5 overflow-x-auto px-gutter [scrollbar-width:none]">
            {CHIP_NAV.chips.map((chip, index) => {
              const active = chip.id === current;
              return (
                <li key={chip.id} className="shrink-0">
                  <button
                    type="button"
                    aria-current={active ? "true" : undefined}
                    onClick={() => go(index)}
                    className={`min-h-touch-min min-w-[52px] rounded-pill px-4 text-chat ${
                      active ? "bg-primary text-surface" : "bg-surface text-text inset-ring inset-ring-line"
                    }`}
                  >
                    {chip.label}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </div>
  );
}
