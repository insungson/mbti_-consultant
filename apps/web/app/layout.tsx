import type { Metadata, Viewport } from "next";
import tokens from "@design/tokens.json";
import { flowCopy } from "@/lib/content";
import { DEFAULT_TITLE, SITE, sharePreview } from "@/lib/site";
import { fontVariables } from "./fonts";
import "./globals.css";

// 검색 · 공유 미리보기의 기본값(stage3_plan.md 3-3). 주소가 들어가는 값은 SITE.origin 을 앞에 붙여 완성된다.
// 대표 주소(canonical)는 여기 두지 않는다 — 아래 화면이 물려받아 모두 "/" 가 되기 때문이다. 검색에 올리는 화면이 저마다 적는다.
export const metadata: Metadata = {
  metadataBase: new URL(SITE.origin),
  title: {
    default: DEFAULT_TITLE,
    template: `%s · ${flowCopy.brand.name}`,
  },
  description: flowCopy.landing.subline,
  applicationName: flowCopy.brand.name,
  ...sharePreview(),
  // 일반 공개 전에는 모든 화면을 검색에서 뺀다. 화면이 robots 를 따로 적으면 그쪽이 쓰인다(모두 빼는 쪽이다).
  ...(SITE.indexable ? {} : { robots: { index: false, follow: false } }),
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: tokens.color.bg.value,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" className={fontVariables}>
      <body>
        <div className="mx-auto flex min-h-dvh w-full max-w-app flex-col bg-bg">{children}</div>
      </body>
    </html>
  );
}
