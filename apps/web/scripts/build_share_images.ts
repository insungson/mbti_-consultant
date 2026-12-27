// 공유 미리보기 그림(1200×630)과 아이콘을 만든다. 손으로 돌리는 도구다(빌드 때 돌지 않는다):
//
//   bun run --cwd apps/web share-images
//
// 언제 다시 돌리나: 서비스 이름 · 한 줄 소개(data/flow-copy.json 의 brand · landing.headline), 꽃 이름 · 꽃말(data/flowers.json),
// 꽃 · 새싹 그림(docs/design/assets), 색(docs/design/tokens.json)을 고쳤을 때.
// 만든 것은 저장소에 올린다: docs/design/assets/og · docs/design/assets/icons(→ prepare.ts 가 public/ 으로 복사),
// app/icon.svg · app/apple-icon.png · app/favicon.ico(Next.js 가 <head> 에 넣는다).
//
// 필요한 것: macOS, Chrome(머리 없이 화면을 찍는다. 다른 곳에 있으면 CHROME_PATH), 인터넷(글꼴을 Google Fonts 에서 받는다).
// 화면에 쓰는 글꼴 · 색 · 그림과 같은 것을 쓰고, 문구는 새로 쓰지 않는다.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const WEB = join(import.meta.dir, "..");
const ROOT = join(WEB, "..", "..");
const ASSETS = join(ROOT, "docs", "design", "assets");
const WORK = join(WEB, ".capture", "share-images");
const CHROME = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const readJson = (path: string) => JSON.parse(readFileSync(join(ROOT, path), "utf-8"));
const tokens = readJson("docs/design/tokens.json") as { color: Record<string, { value: string }> };
const flowCopy = readJson("data/flow-copy.json") as {
  brand: { name: string; tagline: string };
  landing: { headline: string };
};
const flowers = (readJson("data/flowers.json") as { flowers: Record<string, { name: string; slug: string; line: string }> }).flowers;
const color = (name: string) => tokens.color[name].value;

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** 그림을 화면에 바로 박는다. 움직임(새싹이 벌어지는 것)은 뺀다 — 찍는 순간에 따라 모양이 달라지지 않게 */
const inlineSvg = (path: string) => readFileSync(join(ASSETS, path), "utf-8").replace(/<style>[\s\S]*?<\/style>/, "");
const flowerSvg = (code: string) => inlineSvg(join("flowers", `${code}-${flowers[code].slug}.svg`));

const FONTS = `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@400;700&family=Gowun+Dodum&display=block">`;

function page(body: string, css: string): string {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">${FONTS}<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:100%;height:100%;overflow:hidden}
body{background:${color("bg")};color:${color("text")};font-family:"Gowun Dodum",sans-serif;word-break:keep-all}
.serif{font-family:"Gowun Batang",serif;font-weight:700}
.circle{display:flex;align-items:center;justify-content:center;border-radius:50%;background:${color("surface")};border:2px solid ${color("line")}}
.circle svg{width:72%;height:72%}
.chip{display:inline-block;border-radius:999px;background:${color("chip")};color:${color("text")}}
${css}</style></head><body>${body}</body></html>`;
}

/** 기본 미리보기: 서비스 이름 · 랜딩의 첫 문장 · 16가지 꽃 */
function defaultCard(): string {
  const circles = Object.keys(flowers)
    .map((code) => `<div class="circle">${flowerSvg(code)}</div>`)
    .join("");
  return page(
    `<main><h1 class="serif">${escapeHtml(flowCopy.brand.name)}</h1>
<p class="lead">${escapeHtml(flowCopy.landing.headline)}</p><div class="grid">${circles}</div></main>`,
    `main{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:36px 60px 40px}
h1{font-size:112px;line-height:1.15}
.lead{font-size:38px;color:${color("textSub")};margin-top:8px}
.grid{display:grid;grid-template-columns:repeat(8,104px);gap:14px 18px;margin-top:44px}
.grid .circle{width:104px;height:104px}`,
  );
}

/** 유형 미리보기: 그 유형의 꽃 그림 · 유형 코드 · 꽃 이름 · 꽃말 */
function typeCard(code: string): string {
  const flower = flowers[code];
  // 글 자리는 640px 이다. 이름이 길면(호랑가시나무 · 포인세티아) 한 줄에 들어오게 글자를 줄인다
  const nameSize = Math.min(112, Math.floor(600 / [...flower.name].length));
  return page(
    `<main><div class="circle">${flowerSvg(code)}</div><div class="text"><p class="chip">${code}</p>
<h1 class="serif" style="font-size:${nameSize}px">${escapeHtml(flower.name)}</h1><p class="lead">${escapeHtml(flower.line)}</p>
<p class="brand">${escapeHtml(flowCopy.brand.name)} · ${escapeHtml(flowCopy.brand.tagline)}</p></div></main>`,
    `main{height:100%;display:flex;align-items:center;gap:56px;padding:0 72px}
main>.circle{flex:none;width:360px;height:360px;border-width:3px}
.text{flex:1;min-width:0}
.chip{font-size:34px;letter-spacing:.06em;padding:8px 26px}
h1{line-height:1.2;margin-top:18px;white-space:nowrap}
.lead{font-size:36px;line-height:1.4;color:${color("textSub")};margin-top:10px;text-wrap:balance}
.brand{font-size:28px;color:${color("textMuted")};margin-top:44px}`,
  );
}

const BUD = inlineSvg(join("scenes", "bud.svg"));
/** 새싹만 꽉 차게 자른 것(브라우저 탭 아이콘). 배경이 없다 */
const BUD_TIGHT = BUD.replace('viewBox="0 0 80 80"', 'viewBox="5 12 70 70"');

/** 아이콘 한 장. background 가 없으면 투명하다. scale 은 새싹이 차지하는 비율 */
function iconPage(svg: string, background: string | null, scale: number): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
*{margin:0;padding:0}html,body{width:100%;height:100%;overflow:hidden;background:${background ?? "transparent"}}
body{display:flex;align-items:center;justify-content:center}
svg{width:${scale * 100}%;height:${scale * 100}%}</style></head><body>${svg}</body></html>`;
}

function shoot(html: string, out: string, width: number, height: number, transparent = false): void {
  const source = join(WORK, `${out.split("/").pop()}.html`);
  writeFileSync(source, html);
  // Chrome 창은 아주 작게 열리지 않는다. 작은 아이콘은 몇 배로 크게 찍은 뒤 줄인다(macOS 의 sips)
  const zoom = Math.ceil(512 / Math.min(width, 512));
  const result = Bun.spawnSync(
    [
      CHROME,
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      `--window-size=${width * zoom},${height * zoom}`,
      // 글꼴을 다 받을 때까지 기다린다
      "--virtual-time-budget=15000",
      ...(transparent ? ["--default-background-color=00000000"] : []),
      `--screenshot=${out}`,
      `file://${source}`,
    ],
    { stderr: "pipe", stdout: "pipe" },
  );
  if (result.exitCode !== 0) throw new Error(`Chrome 이 그림을 찍지 못했다: ${out}\n${result.stderr.toString().slice(-400)}`);
  if (zoom > 1) {
    const shrink = Bun.spawnSync(["/usr/bin/sips", "-z", String(height), String(width), out], { stderr: "pipe", stdout: "pipe" });
    if (shrink.exitCode !== 0) throw new Error(`그림을 줄이지 못했다: ${out}\n${shrink.stderr.toString().slice(-400)}`);
  }
  const size = pngSize(readFileSync(out));
  if (size.width !== width || size.height !== height) {
    throw new Error(`크기가 다르다: ${out} ${size.width}×${size.height} (바란 것 ${width}×${height})`);
  }
}

function pngSize(png: Buffer): { width: number; height: number } {
  if (png.toString("latin1", 1, 4) !== "PNG") throw new Error("PNG 가 아니다");
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

/** PNG 여러 장을 .ico 하나로 묶는다(ICO 는 PNG 를 그대로 담을 수 있다) */
function ico(pngs: Buffer[]): Buffer {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach((png, index) => {
    const { width, height } = pngSize(png);
    const entry = 6 + 16 * index;
    header.writeUInt8(width % 256, entry);
    header.writeUInt8(height % 256, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...pngs]);
}

rmSync(WORK, { recursive: true, force: true });
for (const dir of [WORK, join(ASSETS, "og"), join(ASSETS, "icons")]) mkdirSync(dir, { recursive: true });

shoot(defaultCard(), join(ASSETS, "og", "default.png"), 1200, 630);
for (const code of Object.keys(flowers)) shoot(typeCard(code), join(ASSETS, "og", `${code}.png`), 1200, 630);

// 홈 화면 아이콘: 배경이 있다. maskable 은 기기가 둥글게 잘라도 새싹이 남게 작게 둔다
const tint = color("primaryTint");
shoot(iconPage(BUD_TIGHT, tint, 0.66), join(ASSETS, "icons", "icon-192.png"), 192, 192);
shoot(iconPage(BUD_TIGHT, tint, 0.66), join(ASSETS, "icons", "icon-512.png"), 512, 512);
shoot(iconPage(BUD_TIGHT, tint, 0.5), join(ASSETS, "icons", "icon-maskable-512.png"), 512, 512);
shoot(iconPage(BUD_TIGHT, tint, 0.62), join(WEB, "app", "apple-icon.png"), 180, 180);

// 브라우저 탭 아이콘: 벡터(icon.svg)와, 그것을 모르는 곳을 위한 favicon.ico(32 · 48)
writeFileSync(join(WEB, "app", "icon.svg"), `${BUD_TIGHT.trim()}\n`);
const small = [32, 48].map((size) => {
  const out = join(WORK, `favicon-${size}.png`);
  shoot(iconPage(BUD_TIGHT, null, 1), out, size, size, true);
  return readFileSync(out);
});
writeFileSync(join(WEB, "app", "favicon.ico"), ico(small));

console.log(`[share-images] 미리보기 ${Object.keys(flowers).length + 1}장 → docs/design/assets/og · 아이콘 → docs/design/assets/icons, app/`);
