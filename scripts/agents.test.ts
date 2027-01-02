// 에이전트(.claude/agents) · 스킬(.agents/skills) 파일이 제 모양인지 훑는다. 에이전트를 실제로 부르지는 않는다.
// 저장소가 공개라서, 이 파일들에 개인 경로 · 키 모양 글자가 들어가지 않았는지도 본다.
import { describe, expect, test } from "bun:test";
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const AGENTS_DIR = join(ROOT, ".claude", "agents");
const SKILLS_DIR = join(ROOT, ".agents", "skills");
const SKILL_LINKS = join(ROOT, ".claude", "skills");

/** 개발 흐름의 역할과 모델. 구현 · 화면 확인은 sonnet, 읽기 전용 검토 · 판정은 opus (계획에서 정한 표기 그대로) */
const FLOW_AGENTS: Record<string, string> = {
  "dev-orchestrator": "claude-sonnet-5-5",
  "change-reviewer": "claude-opus-5-5",
  "screen-checker": "claude-sonnet-5-5",
};
const READ_ONLY_AGENTS = ["change-reviewer", "screen-checker"];
const FLOW_SKILLS = ["dev-flow", "dev-standards", "review-rubric"];

interface Doc {
  file: string;
  text: string;
  fields: Record<string, string>;
  lists: Record<string, string[]>;
  body: string;
}
/** 머리(frontmatter)의 `키: 값`과 `- 항목` 목록만 읽는다(여러 줄 값은 첫 줄만) */
function read(file: string): Doc {
  const text = readFileSync(file, "utf8");
  const match = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) throw new Error(`머리(---)가 없다: ${file}`);
  const fields: Record<string, string> = {};
  const lists: Record<string, string[]> = {};
  let current = "";
  for (const line of match[1]!.split("\n")) {
    const pair = line.match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    const item = line.match(/^\s+-\s+(.+)$/);
    if (pair) {
      current = pair[1]!;
      fields[current] = pair[2]!.replace(/^"(.*)"$/, "$1").trim();
    } else if (item && current) {
      (lists[current] ??= []).push(item[1]!.trim());
    }
  }
  return { file, text, fields, lists, body: match[2]! };
}
const agents = readdirSync(AGENTS_DIR)
  .filter((name) => name.endsWith(".md"))
  .map((name) => read(join(AGENTS_DIR, name)));
const skills = readdirSync(SKILLS_DIR)
  .filter((name) => existsSync(join(SKILLS_DIR, name, "SKILL.md")))
  .map((name) => ({ dir: name, ...read(join(SKILLS_DIR, name, "SKILL.md")) }));
const agent = (name: string) => agents.find((doc) => doc.fields.name === name)!;

describe("에이전트 파일", () => {
  test("모두 이름과 설명이 있고, 이름은 파일 이름과 같다", () => {
    expect(agents.length).toBeGreaterThanOrEqual(Object.keys(FLOW_AGENTS).length + 1);
    for (const doc of agents) {
      expect(doc.fields.name).toMatch(/^[a-z][a-z0-9-]+$/);
      expect(doc.file.endsWith(`${doc.fields.name}.md`)).toBe(true);
      expect(doc.fields.description).toBeTruthy();
      expect(doc.fields.model).toBeTruthy();
    }
  });

  test.each(Object.entries(FLOW_AGENTS))("%s 의 모델은 %s", (name, model) => {
    expect(agent(name)).toBeDefined();
    expect(agent(name).fields.model).toBe(model);
  });

  test.each(Object.keys(FLOW_AGENTS))("%s 는 턴 한도 · 노력 수준 · 미리 읽는 스킬이 있다", (name) => {
    const doc = agent(name);
    expect(Number(doc.fields.maxTurns)).toBeGreaterThan(0);
    expect(["low", "medium", "high"]).toContain(doc.fields.effort);
    expect(doc.lists.skills?.length).toBeGreaterThan(0);
  });

  test("미리 읽는 스킬은 실제로 있는 스킬이다", () => {
    const names = skills.map((skill) => skill.fields.name);
    for (const doc of agents) for (const skill of doc.lists.skills ?? []) expect(names).toContain(skill);
  });

  test.each(READ_ONLY_AGENTS)("%s 는 고치는 도구를 받지 않는다", (name) => {
    const tools = agent(name).fields.tools!.split(",").map((tool) => tool.trim());
    expect(tools).not.toContain("Edit");
    expect(tools).not.toContain("Write");
    expect(agent(name).fields.disallowedTools).toContain("Edit");
    expect(agent(name).fields.disallowedTools).toContain("Write");
    expect(agent(name).body).toMatch(/READ-ONLY|읽기 전용/);
  });

  test("구현하는 에이전트는 사용자만 하는 일을 하지 않는다고 적혀 있다", () => {
    const body = agent("dev-orchestrator").body;
    for (const word of ["커밋", "푸시", "배포", "실제 모델 호출", "운영 값 파일"]) expect(body).toContain(word);
    expect(body).toContain("검사를 통과시키려고");
    expect(body).toContain("최대 8회");
  });
});

describe("스킬 파일", () => {
  test("모두 이름과 설명이 있고, 이름은 폴더 이름과 같다", () => {
    for (const skill of skills) {
      expect(skill.fields.name).toBe(skill.dir);
      expect(skill.fields.description).toBeTruthy();
    }
  });

  test.each(FLOW_SKILLS)("%s 가 있다", (name) => {
    expect(skills.map((skill) => skill.dir)).toContain(name);
  });

  test("스킬마다 .claude/skills 에 같은 파일로 가는 링크가 있다", () => {
    for (const skill of skills) {
      const link = join(SKILL_LINKS, skill.dir);
      expect(lstatSync(link).isSymbolicLink()).toBe(true);
      expect(readlinkSync(link)).toBe(`../../.agents/skills/${skill.dir}`);
      expect(readFileSync(join(link, "SKILL.md"), "utf8")).toBe(skill.text);
    }
  });

  test("진입 스킬은 세 역할과 종료 조건을 적는다", () => {
    const body = skills.find((skill) => skill.dir === "dev-flow")!.body;
    for (const name of Object.keys(FLOW_AGENTS)) expect(body).toContain(name);
    expect(body).toContain("막는 항목 0");
    expect(body).toContain("최대 3바퀴");
  });

  test("스킬 · 에이전트가 가리키는 저장소 안의 파일은 실제로 있다", () => {
    const missing: string[] = [];
    for (const doc of [...agents, ...skills.filter((skill) => FLOW_SKILLS.includes(skill.dir))]) {
      for (const [, path] of doc.body.matchAll(/`((?:apps|packages|scripts|data|docs|deploy|evals)\/[A-Za-z0-9_./-]+\.[a-z]+)`/g)) {
        if (!existsSync(join(ROOT, path!))) missing.push(`${doc.fields.name}: ${path}`);
      }
    }
    expect(missing).toEqual([]);
  });
});

describe("공유 설정 · 공개 저장소", () => {
  test("서브에이전트의 기본 모델은 sonnet (에이전트 파일에 적은 모델이 이긴다)", () => {
    const settings = JSON.parse(readFileSync(join(ROOT, ".claude", "settings.json"), "utf8"));
    expect(settings.env.CLAUDE_CODE_SUBAGENT_MODEL).toBe("sonnet");
  });

  test("개인 폴더 경로 · 키 모양 글자가 없다", () => {
    const shared = [...agents, ...skills, { file: ".claude/settings.json", text: readFileSync(join(ROOT, ".claude", "settings.json"), "utf8") }];
    const patterns = [/\/Users\/[^/\s]+/, /\/home\/[^/\s]+/, /sk-[A-Za-z0-9_-]{20,}/, /AIza[0-9A-Za-z_-]{20,}/, /[A-Za-z0-9_-]{40,}/];
    for (const doc of shared) for (const pattern of patterns) expect(`${doc.file}: ${doc.text.match(pattern)?.[0] ?? ""}`).toBe(`${doc.file}: `);
  });
});
