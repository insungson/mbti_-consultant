import type { ComponentProps } from "react";

// 흰 카드. hero(28)는 랜딩 히어로, card(20)는 기본, small(16)은 목록 안 작은 카드
const RADIUS = { hero: "rounded-hero", card: "rounded-card", small: "rounded-card-small" } as const;

export function Card({
  radius = "card",
  className = "",
  ...rest
}: { radius?: keyof typeof RADIUS } & ComponentProps<"div">) {
  return <div className={`bg-surface ${RADIUS[radius]} ${className}`} {...rest} />;
}
