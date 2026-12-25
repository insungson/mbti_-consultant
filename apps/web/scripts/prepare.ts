// 개발 서버 · 빌드 전에 돈다(predev · prebuild).
// 1) docs/design/tokens.json → app/tokens.css
// 2) docs/design/assets 의 SVG → public/ (원본은 docs/design/assets, public 쪽은 복사본이라 커밋하지 않는다)
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { renderTokensCss, type DesignTokens } from "./tokens";

const WEB = join(import.meta.dir, "..");
const DESIGN = join(WEB, "..", "..", "docs", "design");

const tokens = JSON.parse(readFileSync(join(DESIGN, "tokens.json"), "utf-8")) as DesignTokens;
writeFileSync(join(WEB, "app", "tokens.css"), renderTokensCss(tokens));

for (const dir of ["flowers", "characters", "scenes"]) {
  const target = join(WEB, "public", dir);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  cpSync(join(DESIGN, "assets", dir), target, { recursive: true, filter: (src) => !src.endsWith(".DS_Store") });
}

console.log(`[prepare] tokens v${tokens._meta.version} → app/tokens.css · SVG → public/flowers, public/characters, public/scenes`);
