import Link from "next/link";
import { FlowerCircle } from "@/components/Flower";
import { flowCopy } from "@/lib/content";

/** 미리 보여 주는 꽃: 계절마다 하나씩(봄 · 여름 · 가을 · 겨울). 시안 round3/01-landing-states */
export const TYPES_CARD_PREVIEW = ["INFP", "ESFP", "INTP", "ISTJ"] as const;

/** 16가지 꽃 둘러보기 → /types */
export function TypesCard() {
  const { typesCard } = flowCopy.landing;
  return (
    <Link
      href="/types"
      className="flex items-center gap-3 rounded-card-small bg-surface py-3 pr-3 pl-3.5 text-text no-underline hover:text-text"
    >
      <span className="flex shrink-0">
        {TYPES_CARD_PREVIEW.map((code) => (
          <span key={code} className="-ml-2 inline-flex rounded-pill ring-2 ring-surface first:ml-0">
            <FlowerCircle typeCode={code} size={44} decorative />
          </span>
        ))}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="leading-[1.5]">{typesCard.title}</span>
        <span className="text-caption text-text-sub">{typesCard.sub}</span>
      </span>
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="shrink-0 text-text-sub"
      >
        <path d="M9 5l7 7-7 7" />
      </svg>
    </Link>
  );
}
