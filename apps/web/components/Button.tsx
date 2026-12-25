import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

// 시안: docs/design/mockups/round2/01-design-system.png '기본 부품', 03-landing 의 버튼, round3/01-landing-states
// primary: 잎색 채움 · secondary: 흰 바탕 + 잎색 테두리 · tint: 새순 바탕(이전 · 처음부터 · 그만두기) · soft: 작은 알약(카드 안 CTA)
type Variant = "primary" | "secondary" | "tint" | "soft";
// default: primary 56 · secondary/tint 50 / inline: 카드 · 하단 고정 줄 안에서 나란히 놓는 52
type Size = "default" | "inline";

const BASE = "inline-flex items-center justify-center gap-2.5 px-4 text-center no-underline transition-colors";

const VARIANT: Record<Variant, string> = {
  primary: "w-full rounded-button bg-primary text-surface hover:bg-primary-hover hover:text-surface",
  secondary:
    "w-full rounded-button bg-surface text-primary inset-ring-[1.5px] inset-ring-primary hover:text-primary-hover hover:inset-ring-primary-hover",
  tint: "w-full rounded-button bg-primary-tint text-text hover:bg-line hover:text-text",
  soft: "min-h-touch-min rounded-pill bg-primary-tint px-3.5 text-chat text-primary-hover hover:text-primary-hover",
};

function sizeClass(variant: Variant, size: Size): string {
  if (variant === "soft") return "";
  if (size === "inline") return "h-button-inline text-[16px]";
  return variant === "primary" ? "h-button-primary text-[17px]" : "h-button-secondary text-[16px]";
}

const DISABLED = "disabled:bg-disabled-bg disabled:text-disabled-text disabled:inset-ring-0 disabled:hover:bg-disabled-bg";

interface CommonProps {
  variant?: Variant;
  size?: Size;
  /** 버튼 글 옆의 작은 보조 문구 (예: "60문항 · 약 10분") */
  hint?: string;
  children: ReactNode;
  className?: string;
}

function Label({ children, hint }: Pick<CommonProps, "children" | "hint">) {
  return (
    <>
      <span>{children}</span>
      {/* 흐리게 하지 않는다: 잎색 위 흰 글자는 5:1 이고, 90%로 낮추면 4.5:1 에 못 미친다 */}
      {hint ? <span className="text-small">{hint}</span> : null}
    </>
  );
}

export function Button({
  variant = "primary",
  size = "default",
  hint,
  children,
  className = "",
  type = "button",
  ...rest
}: CommonProps & Omit<ComponentProps<"button">, "className" | "children">) {
  return (
    <button
      type={type}
      className={`${BASE} ${VARIANT[variant]} ${sizeClass(variant, size)} ${DISABLED} ${className}`}
      {...rest}
    >
      <Label hint={hint}>{children}</Label>
    </button>
  );
}

/** 이동하는 버튼. 화면을 옮길 때는 button 대신 링크를 쓴다 */
export function ButtonLink({
  variant = "primary",
  size = "default",
  hint,
  children,
  className = "",
  ...rest
}: CommonProps & Omit<ComponentProps<typeof Link>, "className" | "children">) {
  return (
    <Link className={`${BASE} ${VARIANT[variant]} ${sizeClass(variant, size)} ${className}`} {...rest}>
      <Label hint={hint}>{children}</Label>
    </Link>
  );
}
