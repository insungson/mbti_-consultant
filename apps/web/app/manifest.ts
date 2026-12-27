import type { MetadataRoute } from "next";
import tokens from "@design/tokens.json";
import { flowCopy } from "@/lib/content";

// 홈 화면에 추가했을 때의 이름 · 아이콘 · 색. 아이콘은 scripts/build_share_images.ts 가 만든다.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${flowCopy.brand.name} · ${flowCopy.brand.tagline}`,
    short_name: flowCopy.brand.name,
    description: flowCopy.landing.subline,
    lang: "ko",
    start_url: "/",
    display: "browser",
    background_color: tokens.color.bg.value,
    theme_color: tokens.color.bg.value,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
