import Image from "next/image";
import type { ReactNode } from "react";
import { characterSrc } from "@/lib/content";

/** 화면 가운데의 안내(준비 중 · 찾을 수 없음 · 불러오지 못함): 움 + 제목 + 설명 + 버튼 */
export function Notice({ title, lines, children }: { title: string; lines: string[]; children: ReactNode }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-gutter py-10 text-center">
      <Image src={characterSrc("um")} alt="" width={84} height={84} unoptimized />
      <h1 className="type-screen-title">{title}</h1>
      <div>
        {lines.map((line, index) => (
          <p key={line} className={index > 0 || lines.length === 1 ? "text-text-sub" : undefined}>
            {line}
          </p>
        ))}
      </div>
      <div className="mt-2 flex w-full flex-col gap-2.5">{children}</div>
    </main>
  );
}
