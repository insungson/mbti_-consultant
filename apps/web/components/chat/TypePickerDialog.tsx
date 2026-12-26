"use client";

import { useId, useState } from "react";
import { Button } from "@/components/Button";
import { FlowerCircle } from "@/components/Flower";
import { TYPE_CODES, getFlower, getSeason, type Season } from "@/lib/content";
import { BottomSheet } from "./BottomSheet";

// 계절 · 꽃은 크기와 모습이 모두 같다. 순서는 꽃 파일의 순서(봄 → 여름 → 가을 → 겨울)를 따른다
const SEASONS: Season[] = ["spring", "summer", "autumn", "winter"];
const DOT: Record<Season, string> = {
  spring: "bg-spring-dot",
  summer: "bg-summer-dot",
  autumn: "bg-autumn-dot",
  winter: "bg-winter-dot",
};

/**
 * 16유형 가운데 하나를 고르는 창 (시안 round3/04).
 * 유형 게이트의 [내 유형 고르기]와 대화 화면의 [상대 유형 알려주기]에 쓴다.
 * 라디오 버튼이라 화살표 키로 꽃 사이를 옮긴다.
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
  const [picked, setPicked] = useState<string | null>(null);
  const groupName = useId();

  return (
    <BottomSheet
      open={open}
      title={title}
      description={hint}
      onClose={onCancel}
      footer={
        <>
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
        </>
      }
    >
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
    </BottomSheet>
  );
}
