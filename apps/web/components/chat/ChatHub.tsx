"use client";

import Image from "next/image";
import Link from "next/link";
import { FlowerCircle } from "@/components/Flower";
import { TabBar } from "@/components/TabBar";
import { chatPath, type HubCard } from "@/lib/chatEntry";
import type { CrisisResource } from "@/lib/chatSafety";
import { characterSrc, fill, flowCopy, getFlower } from "@/lib/content";
import { useChatConsent } from "@/lib/useChatConsent";
import { useStoredResult } from "@/lib/useStoredResult";
import { Under14Screen } from "./Under14Screen";

/**
 * 상담 허브 (design_spec §5.7, 시안 round2/05 왼쪽). API 없이 뜬다.
 * - 결과가 있으면 헤더에 내 꽃 칩, 제목 아래에 "세 친구 모두 … 유형에 맞춰 이야기해요."
 * - 결과가 없어도 카드는 보인다. 누르면 유형 게이트가 나온다
 * - 만 14세 미만을 고른 기기는 카드 대신 안내 화면을 본다
 */
export function ChatHub({ cards, youth }: { cards: HubCard[]; youth: CrisisResource | null }) {
  const { result } = useStoredResult();
  const { ready, ageGroup } = useChatConsent();
  const { chatHub, nav } = flowCopy;

  if (ready && ageGroup === "under14") return <Under14Screen youth={youth} />;

  const mine = result ? { typeCode: result.typeCode, flower: getFlower(result.typeCode).name } : null;
  return (
    <>
      <header className="flex min-h-[64px] shrink-0 items-center justify-between gap-2 px-gutter pt-5">
        <h1 className="type-screen-title">{nav.chat}</h1>
        {mine ? (
          <span className="inline-flex items-center gap-1.5 rounded-pill bg-surface py-1 pr-3 pl-1 text-small">
            <FlowerCircle typeCode={mine.typeCode} size={28} decorative />
            {fill(chatHub.myFlower, mine)}
          </span>
        ) : null}
      </header>
      <main className="flex flex-1 flex-col gap-3.5 px-gutter pt-3.5 pb-5">
        <p className="text-[16px] leading-[1.55]">
          {chatHub.heading}
          {mine ? <span className="block text-chat text-text-sub">{fill(chatHub.subline, mine)}</span> : null}
        </p>
        <ul className="flex flex-col gap-3.5">
          {cards.map(({ id, name, label, character, summary, starter }) => (
            <li key={id}>
              <Link
                href={chatPath(id)}
                className="flex flex-col gap-2.5 rounded-card bg-surface p-4 text-text no-underline hover:text-text"
              >
                <span className="flex items-center gap-3">
                  <span className="flex size-[60px] shrink-0 items-center justify-center rounded-pill bg-bg">
                    <Image src={characterSrc(character)} alt="" width={46} height={46} unoptimized />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-baseline gap-1.5">
                      <span className="type-section leading-[1.3]">{name}</span>
                      <span className="text-small text-text-sub">{label}</span>
                    </span>
                    <span className="text-chat">{summary}</span>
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
                </span>
                <span className="self-start rounded-[14px] bg-chip px-3 py-2 text-small leading-[1.45]">{starter}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="text-caption text-text-sub">{chatHub.storageNote}</p>
      </main>
      <TabBar current="chat" />
    </>
  );
}
