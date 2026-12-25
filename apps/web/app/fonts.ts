import { Gaegu, Gowun_Batang, Gowun_Dodum } from "next/font/google";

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

/** <html> 에 붙이는 글꼴 변수 묶음. 화면 틀(layout.tsx)과 전체 오류 화면(global-error.tsx)이 같이 쓴다 */
export const fontVariables = `${gowunBatang.variable} ${gowunDodum.variable} ${gaegu.variable}`;
