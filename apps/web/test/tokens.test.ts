// app/tokens.css 가 docs/design/tokens.json 과 맞는지. 토큰을 고친 뒤 `bun run prepare:web` 을 잊으면 여기서 잡힌다.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderTokensCss, type DesignTokens } from "../scripts/tokens";

const WEB = join(import.meta.dir, "..");
const tokens = JSON.parse(
  readFileSync(join(WEB, "..", "..", "docs", "design", "tokens.json"), "utf-8")
) as DesignTokens;

test("app/tokens.css 는 tokens.json 에서 만든 결과와 같다", () => {
  expect(readFileSync(join(WEB, "app", "tokens.css"), "utf-8")).toBe(renderTokensCss(tokens));
});

test("토큰의 색 · 글꼴 · 글자 크기가 모두 CSS 로 나온다", () => {
  const css = renderTokensCss(tokens);
  expect(css).toContain("--color-primary: #4F7A54;");
  expect(css).toContain("--color-disabled-bg: #C9D6C4;");
  expect(css).toContain("--color-winter-dot: #7F78B8;");
  expect(css).toContain("--radius-bubble: 20px 20px 20px 6px;");
  expect(css).toContain("--spacing-touch-min: 44px;");
  expect(css).toContain('--font-display: var(--font-gowun-batang), "Gowun Batang", serif;');
  expect(css).toContain("@utility type-report-section {");
  for (const name of Object.keys(tokens.typeScale)) {
    if (!name.startsWith("_")) expect(css).toContain(`--text-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:`);
  }
});
