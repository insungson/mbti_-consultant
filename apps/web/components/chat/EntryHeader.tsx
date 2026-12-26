import Image from "next/image";
import Link from "next/link";
import { characterSrc, flowCopy, type Counselor } from "@/lib/content";

/**
 * 상담사 주소(/chat/[personaId])의 헤더: 뒤로(상담사 목록) + 얼굴 + 이름 · 라벨 (시안 round3/04).
 * 화면에 다른 제목이 없을 때만 이름을 제목(h1)으로 쓴다.
 */
export function EntryHeader({ counselor, asTitle = false }: { counselor: Counselor; asTitle?: boolean }) {
  const Name = asTitle ? "h1" : "p";
  return (
    <header className="flex shrink-0 items-center gap-2 px-gutter pt-3">
      <Link
        href="/chat"
        aria-label={flowCopy.chat.backLabel}
        className="-ml-2.5 flex size-touch-min shrink-0 items-center justify-center rounded-pill text-text hover:text-text"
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
      <span className="flex size-9 shrink-0 items-center justify-center rounded-pill bg-surface">
        <Image src={characterSrc(counselor.character)} alt="" width={28} height={28} unoptimized />
      </span>
      <Name className="flex items-baseline gap-1.5">
        <span className="font-display text-[17px] font-bold">{counselor.name}</span>
        <span className="text-small text-text-sub">{counselor.label}</span>
      </Name>
    </header>
  );
}
