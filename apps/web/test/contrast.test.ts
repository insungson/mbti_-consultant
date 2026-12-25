// 글자 색과 바탕 색 조합이 대비 4.5:1 을 지키는지 (docs/design/design_spec.md §3, WCAG 1.4.3).
// 토큰 값을 바꾸면 여기서 먼저 잡힌다. 화면에서 실제로 겹치는 조합만 적는다 — 새 조합을 쓰면 여기에 더한다.
// 화면 전체 점검(투명도 · 겹친 바탕 포함)은 1-6에서 브라우저로 따로 했다(docs/plan/stage1_plan.md §2 1-6).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const tokens = JSON.parse(
  readFileSync(join(import.meta.dir, "..", "..", "..", "docs", "design", "tokens.json"), "utf-8")
) as {
  color: Record<string, { value?: string; bg?: string; text?: string }>;
  season: Record<string, string | { tint: string; dot: string }>;
};

const color = (name: string): string => {
  const value = tokens.color[name]?.value;
  if (!value) throw new Error(`토큰에 없는 색: ${name}`);
  return value;
};

function luminance(hex: string): number {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const seasonTints = Object.entries(tokens.season).flatMap(([name, season]) =>
  typeof season === "string" ? [] : [[`${name} tint`, season.tint] as const]
);

// [글자, 바탕, 쓰는 곳]
const PAIRS: [string, string, string][] = [
  ["text", "bg", "본문"],
  ["text", "surface", "카드 안 본문"],
  ["text", "primaryTint", "새순 바탕 안내 · 보조 버튼"],
  ["text", "accent", "움의 말풍선"],
  ["textSub", "bg", "보조 글자 · 답한 문항"],
  ["textSub", "surface", "카드 안 보조 글자"],
  ["textSub", "primaryTint", "면책 띠"],
  ["textMuted", "surface", "꺼진 탭"],
  ["surface", "primary", "주 버튼 · 켜진 칩"],
  ["surface", "primaryHover", "주 버튼 hover"],
  ["primary", "surface", "테두리 버튼 · 카드 안 링크"],
  ["primary", "bg", "바탕 위 링크 · 켜진 탭"],
  ["primaryHover", "primaryTint", "새순 바탕 위 잎색 글자"],
  ["primaryHover", "surface", "유형 코드 칩"],
];

describe("색 대비", () => {
  test.each(PAIRS)("%s / %s (%s) 4.5:1 이상", (fg, bg) => {
    expect(contrast(color(fg), color(bg))).toBeGreaterThanOrEqual(4.5);
  });

  test("계절 배지: 네 계절 바탕 위 본문 글자 4.5:1 이상", () => {
    expect(seasonTints.length).toBe(4);
    for (const [name, tint] of seasonTints) expect(contrast(color("text"), tint), name).toBeGreaterThanOrEqual(4.5);
  });

  test("누를 수 없는 버튼의 글자도 읽을 수 있다", () => {
    const { bg, text } = tokens.color.disabled;
    expect(contrast(text!, bg!)).toBeGreaterThanOrEqual(4.5);
  });
});
