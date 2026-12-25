import type { Pole, TieBreaker } from "@repo/core/assessment";
import Image from "next/image";
import { useId } from "react";
import { characterSrc, fill, flowCopy } from "@/lib/content";
import { BottomBar } from "./BottomBar";
import { TestHeader } from "./TestHeader";

/**
 * 동점 추가 질문: 장면 하나 + 선택지 둘. 중립은 없고 순서는 고정이다 (user_flow_spec §6.2).
 * 두 선택지는 같은 모습으로 둔다(우열 없음).
 */
export function TieBreakStep({
  tieBreaker,
  index,
  count,
  picked,
  onPick,
  onBack,
  onNext,
}: {
  tieBreaker: TieBreaker;
  /** 0부터 */
  index: number;
  count: number;
  picked: Pole | undefined;
  onPick: (pole: Pole) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { tieBreak, test } = flowCopy;
  const sceneId = useId();
  const last = index === count - 1;
  return (
    <>
      <div className="px-gutter pt-3">
        <TestHeader right={count > 1 ? fill(tieBreak.progress, { current: index + 1, count }) : undefined} />
      </div>
      <main className="flex flex-1 flex-col gap-3.5 px-gutter pt-2 pb-6">
        <h1 className="type-screen-title text-balance">
          {count > 1 ? fill(tieBreak.titleMany, { count }) : tieBreak.title}
        </h1>
        <div className="flex items-center gap-2.5">
          <Image src={characterSrc("um")} alt="" width={40} height={40} unoptimized className="shrink-0" />
          <p className="text-chat">{tieBreak.body}</p>
        </div>
        <div role="radiogroup" aria-labelledby={sceneId} className="flex flex-col gap-2.5 rounded-card bg-surface p-4">
          <p id={sceneId} className="type-section pb-1 text-balance">
            {tieBreaker.text_ko}
          </p>
          {tieBreaker.options.map((option) => (
            <label
              key={option.pole}
              className="flex min-h-[64px] cursor-pointer items-center gap-3 rounded-button bg-bg px-4 py-3 inset-ring-[1.5px] inset-ring-line has-checked:bg-surface has-checked:inset-ring-2 has-checked:inset-ring-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary-hover"
            >
              <input
                type="radio"
                name={sceneId}
                value={option.pole}
                checked={picked === option.pole}
                onChange={() => onPick(option.pole)}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className="size-[22px] shrink-0 rounded-pill border-2 border-sage bg-surface peer-checked:border-primary peer-checked:bg-primary peer-checked:inset-ring-[3px] peer-checked:inset-ring-surface"
              />
              <span>{option.text_ko}</span>
            </label>
          ))}
        </div>
      </main>
      <BottomBar
        onPrev={onBack}
        nextLabel={last ? test.finishButton : test.nextButton}
        nextDisabled={picked === undefined}
        onNext={onNext}
      />
    </>
  );
}
