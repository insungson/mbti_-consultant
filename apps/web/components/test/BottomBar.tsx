import type { ReactNode } from "react";
import { Button } from "@/components/Button";
import { flowCopy } from "@/lib/content";

/** 검사 화면 아래 고정 줄: 안내 한 줄 + [이전] [다음 · 결과 보기] (design_spec §5.2) */
export function BottomBar({
  note,
  onPrev,
  nextLabel,
  nextDisabled,
  onNext,
}: {
  note?: ReactNode;
  /** 없으면 [이전]을 그리지 않는다 */
  onPrev?: () => void;
  nextLabel: string;
  nextDisabled: boolean;
  onNext: () => void;
}) {
  return (
    <div className="sticky bottom-0 z-10 flex shrink-0 flex-col gap-2 border-t border-line bg-surface px-gutter pt-3 pb-[max(22px,env(safe-area-inset-bottom))]">
      {note ? <p className="text-center text-caption text-text-sub">{note}</p> : null}
      <div className="flex gap-2">
        {onPrev ? (
          <Button variant="tint" size="inline" className="flex-none basis-[96px]" onClick={onPrev}>
            {flowCopy.test.prevButton}
          </Button>
        ) : null}
        <Button size="inline" className="flex-1" disabled={nextDisabled} onClick={onNext}>
          {nextLabel}
        </Button>
      </div>
    </div>
  );
}
