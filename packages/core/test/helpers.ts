// 테스트 공용: 저장소 루트의 data/ 와 골든 케이스를 읽는다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { QuestionsFile, ScoringFile } from "../src/assessment";

const ROOT = join(import.meta.dir, "..", "..", "..");

export function readJson<T>(...path: string[]): T {
  return JSON.parse(readFileSync(join(ROOT, ...path), "utf-8")) as T;
}

export const questionsFile = readJson<QuestionsFile>("data", "questions.json");
export const scoringFile = readJson<ScoringFile>("data", "scoring.json");
