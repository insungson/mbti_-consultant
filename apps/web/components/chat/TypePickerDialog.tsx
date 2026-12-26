"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { FlowerCircle } from "@/components/Flower";
import { TYPE_CODES, getFlower, getSeason, type Season } from "@/lib/content";

// 계절 · 꽃은 크기와 모습이 모두 같다. 순서는 꽃 파일의 순서(봄 → 여름 → 가을 → 겨울)를 따른다
const SEASONS: Season[] = ["spring", "summer", "autumn", "winter"];
const DOT: Record<Season, string> = {
  spring: "bg-spring-dot",
  summer: "bg-summer-dot",
  autumn: "bg-autumn-dot",
  winter: "bg-winter-dot",
};

/**
 * 16유형 가운데 하나를 고르는 창 (시안 round3/04). 화면을 옮기지 않고 아래에서 올라온다.
 * 유형 게이트의 [내 유형 고르기]에 쓴다. 브라우저의 dialog 와 라디오 버튼을 쓴다 —
 * 바깥 내용은 조작할 수 없고, Esc 로 닫히며, 화살표 키로 꽃 사이를 옮긴다.
 */
export function TypePickerDialog({
  open,
  title,
  hint,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  hint: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: (typeCode: string) => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const titleId = useId();
  const hintId = useId();
  const groupName = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // 화면이 가려질 때 열려 있던 창을 닫는다 (ConfirmDialog 와 같은 이유)
  useLayoutEffect(() => {
    const dialog = ref.current;
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={hintId}
      onClose={onCancel}
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
      className="fixed inset-x-0 top-auto bottom-0 mx-auto mt-auto mb-0 max-h-[calc(100dvh-24px)] w-full max-w-app overflow-y-auto rounded-t-[24px] bg-surface p-0 text-left text-text shadow-[0_-8px_30px_color-mix(in_srgb,var(--color-text)_18%,transparent)] backdrop:bg-text/45"
    >
      <div className="flex flex-col gap-3 px-gutter pt-5">
        <div className="flex flex-col gap-0.5">
          <h2 id={titleId} className="type-section">
            {title}
          </h2>
          <p id={hintId} className="text-small text-text-sub">
            {hint}
          </p>
        </div>
        {SEASONS.map((season) => (
          <fieldset key={season} className="min-w-0">
            <legend className="mb-1.5 text-small">
              <span className={`mr-1.5 inline-block size-2 rounded-pill ${DOT[season]}`} aria-hidden="true" />
              {getSeason(season).name}
            </legend>
            <div className="grid grid-cols-4 gap-1.5">
              {TYPE_CODES.filter((code) => getFlower(code).season === season).map((code) => (
                <label
                  key={code}
                  className="flex cursor-pointer flex-col items-center gap-0.5 rounded-card-small bg-bg px-0.5 pt-2 pb-1.5 text-center has-[:checked]:bg-primary-tint has-[:checked]:inset-ring-2 has-[:checked]:inset-ring-primary has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary-hover"
                >
                  <input
                    type="radio"
                    name={groupName}
                    value={code}
                    checked={picked === code}
                    onChange={() => setPicked(code)}
                    className="sr-only"
                  />
                  <FlowerCircle typeCode={code} size={44} decorative />
                  <span className="text-small leading-[1.3]">{getFlower(code).name}</span>
                  <span className="text-caption leading-[1.2] text-text-sub">{code}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      {/* 화면이 낮아 목록이 넘쳐도 버튼은 늘 보인다 */}
      <div className="sticky bottom-0 flex gap-2 bg-surface px-gutter pt-3 pb-[max(22px,env(safe-area-inset-bottom))]">
        <Button variant="tint" size="inline" className="flex-none basis-[104px]" onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button
          size="inline"
          className="flex-1"
          disabled={picked === null}
          onClick={() => {
            if (picked !== null) onConfirm(picked);
          }}
        >
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
