import Link from "next/link";
import { flowCopy, reportSections } from "@/lib/content";

/** 면책 한 줄 + 개인정보 안내. 랜딩 · 검사 화면 아래 (user_flow_spec §10.4) */
export function Footer() {
  return (
    <footer className="flex shrink-0 flex-col gap-1.5 px-gutter py-6 text-caption text-text-sub">
      <p>{reportSections.notices.disclaimer}</p>
      <Link href="/privacy" className="inline-flex min-h-touch-min items-center self-start underline underline-offset-2">
        {flowCopy.landing.privacyLink}
      </Link>
    </footer>
  );
}
