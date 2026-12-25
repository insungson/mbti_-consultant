import Image from "next/image";
import { flowerSrc, getFlower, getSeason, type Season } from "@/lib/content";

// 계절 색은 밝기 · 채도를 맞춘 네 가지다. 꽃 · 계절은 크기 · 밝기 · 순서로 차이를 두지 않는다(우열 없음).
const TINT: Record<Season, string> = {
  spring: "bg-spring-tint",
  summer: "bg-summer-tint",
  autumn: "bg-autumn-tint",
  winter: "bg-winter-tint",
};
const DOT: Record<Season, string> = {
  spring: "bg-spring-dot",
  summer: "bg-summer-dot",
  autumn: "bg-autumn-dot",
  winter: "bg-winter-dot",
};

/** 계절 색 원 안의 꽃. 모든 유형이 같은 크기의 같은 원을 쓴다 */
export function FlowerCircle({
  typeCode,
  size = 92,
  decorative = false,
}: {
  typeCode: string;
  size?: number;
  /** 바로 옆에 꽃 이름이 글로 있으면 true (스크린리더가 두 번 읽지 않게) */
  decorative?: boolean;
}) {
  const flower = getFlower(typeCode);
  const inner = Math.round(size * 0.7);
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-pill ${TINT[flower.season]}`}
      style={{ width: size, height: size }}
    >
      <Image src={flowerSrc(typeCode)} alt={decorative ? "" : flower.name} width={inner} height={inner} unoptimized />
    </span>
  );
}

/** 계절 정원 배지: 색 점 + "봄 정원" */
export function SeasonBadge({ season }: { season: Season }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-pill px-2.5 py-1 text-small text-text ${TINT[season]}`}>
      <span className={`size-2 rounded-pill ${DOT[season]}`} aria-hidden="true" />
      {getSeason(season).name}
    </span>
  );
}

/** 유형 코드 칩: "INFP" */
export function TypeChip({ typeCode }: { typeCode: string }) {
  return (
    <span className="inline-flex w-fit rounded-pill bg-surface px-2.5 py-1 text-small text-text inset-ring inset-ring-line">
      {typeCode}
    </span>
  );
}
