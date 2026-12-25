import type { Metadata, Viewport } from "next";
import { Gaegu, Gowun_Batang, Gowun_Dodum } from "next/font/google";
import { flowCopy } from "@/lib/content";
import "./globals.css";

// 글꼴 기준: docs/design/tokens.json font. variable 이름은 scripts/tokens.ts 의 FONT_FALLBACK 과 같아야 한다.
// 한글 글리프는 unicode-range 조각으로 나뉘어 필요한 것만 내려받는다.
const gowunBatang = Gowun_Batang({
  weight: ["400", "700"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-gowun-batang",
});
const gowunDodum = Gowun_Dodum({
  weight: "400",
  subsets: ["latin"],
  display: "swap",
  variable: "--font-gowun-dodum",
});
const gaegu = Gaegu({
  weight: "700",
  subsets: ["latin"],
  display: "swap",
  variable: "--font-gaegu",
});

export const metadata: Metadata = {
  title: {
    default: `${flowCopy.brand.name} · ${flowCopy.brand.tagline}`,
    template: `%s · ${flowCopy.brand.name}`,
  },
  description: flowCopy.landing.subline,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#F3F7EF",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" className={`${gowunBatang.variable} ${gowunDodum.variable} ${gaegu.variable}`}>
      <body>
        <div className="mx-auto flex min-h-dvh w-full max-w-app flex-col bg-bg">{children}</div>
      </body>
    </html>
  );
}
