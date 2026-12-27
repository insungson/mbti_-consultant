import { Gaegu, Gowun_Batang, Gowun_Dodum } from "next/font/google";

// 글꼴 기준: docs/design/tokens.json font. variable 이름은 scripts/tokens.ts 의 FONT_FALLBACK 과 같아야 한다.
// 한글 글리프는 unicode-range 조각으로 나뉘어 필요한 것만 내려받는다.
// 고운바탕은 미리 받기를 끈다: 굵기를 둘 주면 Next 가 둘째 굵기의 한글 조각 93개(1.4MB)를 "latin" 으로 잘못 묶어
// 모든 화면의 머리에 미리 받기 표시를 넣는다(느린 망에서 스크립트와 대역을 다퉈 첫 화면이 10초쯤 늦었다, stage3_plan.md 3-8).
// 끄면 조각은 그 글자가 화면에 있을 때만 받는다. 글꼴을 더하거나 굵기를 바꾸면 빌드한 HTML 의 preload 수를 다시 센다.
const gowunBatang = Gowun_Batang({
  weight: ["400", "700"],
  preload: false,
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

/** <html> 에 붙이는 글꼴 변수 묶음. 화면 틀(layout.tsx)과 전체 오류 화면(global-error.tsx)이 같이 쓴다 */
export const fontVariables = `${gowunBatang.variable} ${gowunDodum.variable} ${gaegu.variable}`;
