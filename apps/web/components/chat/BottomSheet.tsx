"use client";

import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * 아래에서 올라오는 창 (시안 round3/04 · 05). 화면을 옮기지 않고 고르거나 볼 것을 띄운다.
 * 브라우저의 dialog 를 쓴다 — 바깥 내용은 조작할 수 없고, Esc 나 바깥을 누르면 닫힌다.
 * footer 는 내용이 길어 스크롤되어도 늘 보인다.
 */
export function BottomSheet({
  open,
  title,
  description,
  onClose,
  footer,
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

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
      aria-describedby={description ? descriptionId : undefined}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      // 창을 부른 화면이 가운데 정렬이어도 창 안은 왼쪽 정렬이다
      className="fixed inset-x-0 top-auto bottom-0 mx-auto mt-auto mb-0 max-h-[calc(100dvh-24px)] w-full max-w-app overflow-y-auto rounded-t-[24px] bg-surface p-0 text-left text-text shadow-[0_-8px_30px_color-mix(in_srgb,var(--color-text)_18%,transparent)] backdrop:bg-text/45"
    >
      <div className="flex flex-col gap-3 px-gutter pt-5">
        <div className="flex flex-col gap-0.5">
          <h2 id={titleId} className="type-section">
            {title}
          </h2>
          {description ? (
            <p id={descriptionId} className="text-small text-text-sub">
              {description}
            </p>
          ) : null}
        </div>
        {children}
      </div>
      <div className="sticky bottom-0 flex gap-2 bg-surface px-gutter pt-3 pb-[max(22px,env(safe-area-inset-bottom))]">
        {footer}
      </div>
    </dialog>
  );
}
