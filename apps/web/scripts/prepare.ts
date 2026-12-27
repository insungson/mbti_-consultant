// 개발 서버 · 빌드 전에 돈다(predev · prebuild).
// 1) docs/design/tokens.json → app/tokens.css
// 2) docs/design/assets 의 그림 → public/ (원본은 docs/design/assets, public 쪽은 복사본이라 커밋하지 않는다)
//    og · icons 는 scripts/build_share_images.ts 가 만들어 둔 공유 미리보기 · 홈 화면 아이콘이다
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PUBLIC_ASSET_FOLDERS } from "../lib/securityHeaders";
import { renderTokensCss, type DesignTokens } from "./tokens";

const WEB = join(import.meta.dir, "..");
const DESIGN = join(WEB, "..", "..", "docs", "design");

const tokens = JSON.parse(readFileSync(join(DESIGN, "tokens.json"), "utf-8")) as DesignTokens;
writeFileSync(join(WEB, "app", "tokens.css"), renderTokensCss(tokens));

// 옮기는 폴더는 캐시 시간을 주는 폴더와 같은 목록이다(lib/securityHeaders.ts)
for (const dir of PUBLIC_ASSET_FOLDERS) {
  const target = join(WEB, "public", dir);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  cpSync(join(DESIGN, "assets", dir), target, { recursive: true, filter: (src) => !src.endsWith(".DS_Store") });
}

console.log(`[prepare] tokens v${tokens._meta.version} → app/tokens.css · 그림 → public/{flowers,characters,scenes,og,icons}`);
