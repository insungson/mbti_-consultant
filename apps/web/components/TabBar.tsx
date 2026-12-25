import Link from "next/link";
import type { ReactNode } from "react";
import { flowCopy } from "@/lib/content";

// 하단 탭 바: 홈 · 내 결과 · 상담. 리포트 · 상담 허브에 보이고, 검사 중과 대화 화면에서는 숨긴다(design_spec §4).
export type TabId = "home" | "result" | "chat";

const ICON: Record<TabId, ReactNode> = {
  home: <path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" />,
  result: (
    <>
      <circle cx="12" cy="9" r="2.2" />
      <path d="M12 6.8c-1.6-3-5-1.6-3.8 1.2M12 6.8c1.6-3 5-1.6 3.8 1.2M9.9 9.6c-3.2.4-3 4 0 3.2M14.1 9.6c3.2.4 3 4 0 3.2M12 11.2V20M12 16c-1.2-1.6-3-2-4.5-1.6M12 17.5c1.2-1.6 3-2 4.5-1.6" />
    </>
  ),
  chat: <path d="M5 6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5v8a1.5 1.5 0 0 1-1.5 1.5H11l-4 3.5V16h-.5A1.5 1.5 0 0 1 5 14.5z" />,
};

const TABS: { id: TabId; href: string }[] = [
  { id: "home", href: "/" },
  { id: "result", href: "/result" },
  { id: "chat", href: "/chat" },
];

/** current 가 없으면 켜진 탭 없이 그린다(공개 유형 페이지) */
export function TabBar({ current }: { current?: TabId }) {
  return (
    <nav
      aria-label={flowCopy.nav.label}
      className="sticky bottom-0 mt-auto flex shrink-0 border-t border-line bg-surface pb-[max(10px,env(safe-area-inset-bottom))]"
    >
      {TABS.map(({ id, href }) => {
        const active = id === current;
        return (
          <Link
            key={id}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-tab-bar flex-1 flex-col items-center justify-center gap-0.5 text-caption no-underline ${
              active ? "text-primary hover:text-primary" : "text-text-muted hover:text-text-muted"
            }`}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {ICON[id]}
            </svg>
            <span>{flowCopy.nav[id]}</span>
          </Link>
        );
      })}
    </nav>
  );
}
