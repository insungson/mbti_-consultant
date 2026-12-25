import Image from "next/image";
import Link from "next/link";
import { COUNSELORS, characterSrc, flowCopy } from "@/lib/content";

/** 상담사 셋 → /chat (design_spec §5.1 "고민은 정원 친구들과") */
export function CounselorCards() {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-chat text-text-sub">{flowCopy.landing.counselorsTitle}</h2>
      <ul className="grid grid-cols-3 gap-2">
        {COUNSELORS.map(({ id, name, label, character }) => (
          <li key={id}>
            <Link
              href="/chat"
              className="flex h-full flex-col items-center gap-0.5 rounded-card-small bg-surface px-1.5 py-2.5 text-text no-underline hover:text-text"
            >
              {/* 이름이 바로 아래 글로 있으므로 그림은 장식으로 둔다 */}
              <Image src={characterSrc(character)} alt="" width={40} height={40} unoptimized />
              <span className="text-chat">{name}</span>
              <span className="text-center text-caption text-text-sub">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
