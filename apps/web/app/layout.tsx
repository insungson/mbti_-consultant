import type { Metadata, Viewport } from "next";
import tokens from "@design/tokens.json";
import { flowCopy } from "@/lib/content";
import { fontVariables } from "./fonts";
import "./globals.css";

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
