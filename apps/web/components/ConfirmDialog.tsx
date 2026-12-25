"use client";

import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { Button } from "./Button";

/**
 * 되돌리기 어려운 일을 한 번 더 묻는 창 (시안: docs/design/mockups/round3/01-landing-states 오른쪽).
 * 브라우저의 dialog 를 쓴다 — 바깥 내용은 조작할 수 없고, Esc 로 닫힌다. 처음 초점은 [그만두기]에 간다.
 */
export function ConfirmDialog({
  open,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const messageId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // 화면이 가려질 때(다른 화면으로 이동) 열려 있던 창을 닫는다. 닫히면 onClose → onCancel 이 불린다.
  // Next.js 가 지나간 화면의 상태를 보존하므로, 닫아 두지 않으면 돌아왔을 때 창이 다시 뜬다.
  useLayoutEffect(() => {
    const dialog = ref.current;
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-labelledby={messageId}
      // Esc 나 dialog.close() 로 닫힌 뒤에 불린다
      onClose={onCancel}
      // 창 바깥(어두운 바탕)을 누르면 그만둔다. 창 안쪽 클릭은 target 이 dialog 가 아니다
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
      className="m-auto w-[calc(100%-2*var(--spacing-gutter))] max-w-[440px] rounded-card bg-surface p-0 text-text shadow-[0_18px_40px_color-mix(in_srgb,var(--color-text)_18%,transparent)] backdrop:bg-text/45"
    >
      <div className="flex flex-col gap-4.5 px-5 pt-5.5 pb-5">
        <p id={messageId} className="text-[16px] leading-[1.6]">
          {message}
        </p>
        <div className="flex gap-2">
          <Button variant="tint" size="inline" className="flex-none basis-[104px]" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button size="inline" className="flex-1" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
