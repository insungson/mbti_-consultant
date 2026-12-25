import Image from "next/image";
import { characterSrc } from "@/lib/content";

/** 안내 정령 움 + 햇살색 말풍선. 손글씨(개구)는 움의 한마디에만 쓴다 (design_spec §2) */
export function MascotBubble({ line, size = 64, className = "" }: { line: string; size?: number; className?: string }) {
  return (
    <div className={`flex items-end gap-1 ${className}`}>
      {/* 말풍선이 같은 내용을 글로 전하므로 그림은 장식으로 둔다 */}
      <Image src={characterSrc("um")} alt="" width={size} height={size} unoptimized className="shrink-0" />
      <p
        className="rounded-[14px_14px_14px_4px] bg-accent px-3 py-2 type-hand text-text"
        style={{ marginBottom: size * 0.55 }}
      >
        {line}
      </p>
    </div>
  );
}
