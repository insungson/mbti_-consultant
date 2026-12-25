import Link from "next/link";
import type { ReactNode } from "react";
import { flowCopy } from "@/lib/content";

/** 검사 화면 헤더: [← 나가기] · 제목 · 오른쪽 글. 나가도 답은 기기에 남아 있다 (design_spec §5.2) */
export function TestHeader({ title, right }: { title?: ReactNode; right?: ReactNode }) {
  return (
    <header className="flex items-center gap-2">
      <Link
        href="/"
        aria-label={flowCopy.test.exitLabel}
        className="-ml-2.5 flex size-touch-min shrink-0 items-center justify-center text-text hover:text-text"
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M15 5l-7 7 7 7" />
        </svg>
      </Link>
      {title ? <h1 className="flex-1 font-display text-[18px] font-bold">{title}</h1> : <span className="flex-1" />}
      {right ? <span className="text-chat text-text-sub">{right}</span> : null}
    </header>
  );
}
