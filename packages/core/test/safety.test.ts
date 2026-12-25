// 코드 안전망의 위기 키워드 감지. 키워드 원본은 data/chatbot-prompts.json (고치지 않고 읽기만 한다).
import { describe, expect, test } from "bun:test";
import { detectCrisis } from "../src/chatbot/safety";
import { readJson } from "./helpers";

const { keywords } = readJson<{ shared: { crisisProtocol: { keywords: string[] } } }>(
  "data",
  "chatbot-prompts.json"
).shared.crisisProtocol;

describe("detectCrisis", () => {
  test("직접 표현을 잡는다", () => {
    expect(detectCrisis("요즘은 그냥 죽고 싶어요", keywords)).toContain("죽고 싶");
  });

  test("띄어쓰기가 달라도 잡는다", () => {
    expect(detectCrisis("죽고싶다는 생각이 들어요", keywords).length).toBeGreaterThan(0);
    expect(detectCrisis("살고싶지 않아요", keywords).length).toBeGreaterThan(0);
  });

  test("일상 고민은 잡지 않는다", () => {
    expect(detectCrisis("요즘 회사 가기가 너무 싫고 자꾸 미뤄요", keywords)).toEqual([]);
    expect(detectCrisis("", keywords)).toEqual([]);
  });
});
