// docs/design/tokens.json → Tailwind 테마 CSS. 값의 원본은 tokens.json 한 곳이다.
// 이 파일은 순수 함수만 둔다(테스트가 app/tokens.css 와 맞는지 확인한다). 파일 쓰기는 prepare.ts.

type ColorToken = { value: string } | { bg: string; text: string };

export interface DesignTokens {
  _meta: { version: string };
  color: Record<string, ColorToken>;
  season: Record<string, string | { tint: string; dot: string }>;
  font: Record<string, string | { ko: string; weight: number }>;
  typeScale: Record<string, string | { font: string; size: number; lineHeight: number }>;
  radius: Record<string, number | string>;
  size: Record<string, number>;
}

/** primaryHover → primary-hover */
const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
/** 20 → "20px", "20 20 20 6" → "20px 20px 20px 6px" */
const px = (value: number | string) => String(value).split(" ").map((n) => `${n}px`).join(" ");

/** next/font 가 만드는 CSS 변수 이름과 대체 글꼴. app/layout.tsx 의 variable 과 같아야 한다 */
const FONT_FALLBACK: Record<string, { variable: string; fallback: string }> = {
  display: { variable: "--font-gowun-batang", fallback: "serif" },
  body: { variable: "--font-gowun-dodum", fallback: "system-ui, sans-serif" },
  hand: { variable: "--font-gaegu", fallback: "cursive" },
};

export function renderTokensCss(tokens: DesignTokens): string {
  const theme: string[] = ["  --color-*: initial;", "  --font-*: initial;"];

  for (const [name, token] of Object.entries(tokens.color)) {
    if ("value" in token) theme.push(`  --color-${kebab(name)}: ${token.value};`);
    else {
      theme.push(`  --color-${kebab(name)}-bg: ${token.bg};`);
      theme.push(`  --color-${kebab(name)}-text: ${token.text};`);
    }
  }
  for (const [name, season] of Object.entries(tokens.season)) {
    if (typeof season === "string") continue;
    theme.push(`  --color-${name}-tint: ${season.tint};`);
    theme.push(`  --color-${name}-dot: ${season.dot};`);
  }
  for (const [name, value] of Object.entries(tokens.radius)) {
    if (name === "phone") continue; // 시안의 폰 목업 전용
    theme.push(`  --radius-${kebab(name)}: ${px(value)};`);
  }
  for (const [name, value] of Object.entries(tokens.size)) {
    theme.push(`  --spacing-${kebab(name)}: ${px(value)};`);
  }

  const inline: string[] = [];
  const weights: Record<string, number> = {};
  for (const [name, font] of Object.entries(tokens.font)) {
    if (typeof font === "string") continue;
    const { variable, fallback } = FONT_FALLBACK[name];
    inline.push(`  --font-${name}: var(${variable}), "${font.ko}", ${fallback};`);
    weights[name] = font.weight;
  }

  const utilities: string[] = [];
  for (const [name, scale] of Object.entries(tokens.typeScale)) {
    if (typeof scale === "string") continue;
    theme.push(`  --text-${kebab(name)}: ${scale.size}px;`);
    theme.push(`  --text-${kebab(name)}--line-height: ${scale.lineHeight};`);
    utilities.push(
      `@utility type-${kebab(name)} {\n` +
        `  font-family: var(--font-${scale.font});\n` +
        `  font-weight: ${weights[scale.font]};\n` +
        `  font-size: ${scale.size}px;\n` +
        `  line-height: ${scale.lineHeight};\n}`
    );
  }

  return [
    `/* 자동 생성 파일 — 직접 고치지 않는다. 원본: docs/design/tokens.json v${tokens._meta.version}`,
    `   다시 만들기: bun run prepare:web (apps/web/scripts/prepare.ts) */`,
    "",
    `@theme {\n${theme.join("\n")}\n}`,
    "",
    `@theme inline {\n${inline.join("\n")}\n}`,
    "",
    utilities.join("\n\n"),
    "",
  ].join("\n");
}
