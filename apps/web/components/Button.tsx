import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

// 시안: docs/design/mockups/round2/01-design-system.png '기본 부품', 03-landing 의 버튼
// primary: 잎색 채움(56) · secondary: 흰 바탕 + 잎색 테두리(50) · soft: 새순 바탕(카드 안 CTA)
type Variant = "primary" | "secondary" | "soft";

const BASE =
  "inline-flex w-full items-center justify-center gap-2.5 rounded-button px-4 text-center no-underline transition-colors";

const VARIANT: Record<Variant, string> = {
  primary: "h-button-primary bg-primary text-[17px] text-surface hover:bg-primary-hover hover:text-surface",
  secondary:
    "h-button-secondary bg-surface text-[16px] text-primary inset-ring-[1.5px] inset-ring-primary hover:text-primary-hover hover:inset-ring-primary-hover",
  soft: "min-h-touch-min w-auto rounded-pill bg-primary-tint px-3.5 text-chat text-primary-hover hover:text-primary-hover",
};

const DISABLED = "disabled:bg-disabled-bg disabled:text-disabled-text disabled:inset-ring-0 disabled:hover:bg-disabled-bg";

interface CommonProps {
  variant?: Variant;
  /** 버튼 글 옆의 작은 보조 문구 (예: "60문항 · 약 10분") */
  hint?: string;
  children: ReactNode;
  className?: string;
}

function Label({ children, hint }: Pick<CommonProps, "children" | "hint">) {
  return (
    <>
      <span>{children}</span>
      {hint ? <span className="text-small opacity-90">{hint}</span> : null}
    </>
  );
}

export function Button({
  variant = "primary",
  hint,
  children,
  className = "",
  type = "button",
  ...rest
}: CommonProps & Omit<ComponentProps<"button">, "className" | "children">) {
  return (
    <button type={type} className={`${BASE} ${VARIANT[variant]} ${DISABLED} ${className}`} {...rest}>
      <Label hint={hint}>{children}</Label>
    </button>
  );
}

/** 이동하는 버튼. 화면을 옮길 때는 button 대신 링크를 쓴다 */
export function ButtonLink({
  variant = "primary",
  hint,
  children,
  className = "",
  ...rest
}: CommonProps & Omit<ComponentProps<typeof Link>, "className" | "children">) {
  return (
    <Link className={`${BASE} ${VARIANT[variant]} ${className}`} {...rest}>
      <Label hint={hint}>{children}</Label>
    </Link>
  );
}
