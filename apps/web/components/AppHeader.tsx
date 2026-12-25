import Link from "next/link";
import type { ReactNode } from "react";
import { flowCopy } from "@/lib/content";

/** 로고 + 오른쪽 자리(기본은 서비스 한 줄 소개). 랜딩 · 리포트에서 쓴다 */
export function AppHeader({ right }: { right?: ReactNode }) {
  return (
    <header className="flex shrink-0 items-center justify-between px-gutter pt-4">
      <Link href="/" className="inline-flex min-h-touch-min items-center font-display text-[26px] font-bold tracking-[-0.01em] text-text no-underline hover:text-text">
        {flowCopy.brand.name}
      </Link>
      {right ?? <span className="text-caption text-text-sub">{flowCopy.brand.tagline}</span>}
    </header>
  );
}
