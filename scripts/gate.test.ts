// 게이트(scripts/gate.ts)의 판단 부분: 어느 단계를 돌리나 · 무엇을 알리나 · 요약이 짧게 남나.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { docsPairProblem, failureLines, followUps, selectSteps, STEPS, summarize, type StepResult } from "./gate";

const ROOT = join(import.meta.dir, "..");
const BASE = ["typecheck", "lint", "test", "report-copy", "chat-replies", "docs-pair"];

describe("selectSteps", () => {
  test("bun run check 의 명령을 빠짐없이 돈다", () => {
    const check = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).scripts.check as string;
    const commands = STEPS.filter((step) => step.cmd && step.id !== "build").map((step) => step.cmd!.join(" "));
    expect(check.split(" && ")).toEqual(commands);
  });

  test("웹에 닿지 않는 변경은 빌드를 돌리지 않는다", () => {
    expect(selectSteps(["apps/api/src/log.ts", "deploy/release.sh", "README.md"])).toEqual(BASE);
    expect(selectSteps([])).toEqual(BASE);
  });

  test.each(["apps/web/app/page.tsx", "packages/core/src/assessment/index.ts", "data/flow-copy.json", "docs/design/tokens.json", "apps/web/app/fonts.ts"])(
    "%s 가 바뀌면 빌드까지 돈다",
    (file) => {
      expect(selectSteps([file])).toEqual([...BASE, "build"]);
    },
  );

  test("빌드에 들어가지 않는 웹 쪽 파일(테스트 · 화면 확인 도구 · 문서)은 빌드를 부르지 않는다", () => {
    expect(selectSteps(["apps/web/test/site.test.ts", "apps/web/scripts/screen/run.ts", "apps/web/AGENTS.md"])).toEqual(BASE);
  });

  test("--full 은 언제나 빌드까지, --only 는 고른 단계만(순서는 정해 둔 대로)", () => {
    expect(selectSteps([], { full: true })).toEqual([...BASE, "build"]);
    expect(selectSteps(["apps/web/app/page.tsx"], { only: ["test", "lint"] })).toEqual(["lint", "test"]);
  });
});

describe("followUps", () => {
  test("아무것도 걸리지 않으면 알림이 없다", () => {
    expect(followUps(["apps/web/app/page.tsx", "README.md"])).toEqual([]);
  });

  test("로그 칸을 고쳤는데 개인정보 안내를 같이 고치지 않았으면 알린다", () => {
    expect(followUps(["apps/api/src/log.ts"]).join("\n")).toContain("data/privacy.json");
    expect(followUps(["apps/api/src/log.ts", "data/privacy.json"]).join("\n")).toContain("privacy_review.md");
  });

  test("문장과 표를 둘 다 같이 고쳤으면 알리지 않는다", () => {
    expect(followUps(["apps/api/src/log.ts", "data/privacy.json", "docs/plan/privacy_review.md"])).toEqual([]);
  });

  test("분석 이벤트 정의만 고치면 웹 쪽과 개인정보 안내를 둘 다 알린다", () => {
    const notes = followUps(["packages/core/src/analytics/index.ts"]);
    expect(notes).toHaveLength(2);
    expect(notes.join("\n")).toContain("apps/web/lib/track.ts");
  });

  test("배포 스크립트 · 꽃 데이터", () => {
    expect(followUps(["deploy/release.sh"]).join("\n")).toContain("연습 폴더");
    expect(followUps(["deploy/README.md"])).toEqual([]);
    expect(followUps(["data/flowers.json"]).join("\n")).toContain("share-images");
  });

  test.each(["evals/chatbot/rubric.json", "evals/chatbot/scenarios.json", "scripts/check_chat_replies.py", "data/chat-limits.json", "data/chatbot-prompts.json"])(
    "%s 가 바뀌면 사용자가 요청한 변경인지 묻는다",
    (file) => {
      expect(followUps([file]).join("\n")).toContain("사용자가 요청한 변경인지");
    },
  );

  test("테스트 · 점검 도구가 바뀌면 느슨해진 곳이 없는지 묻는다", () => {
    expect(followUps(["apps/api/test/session.test.ts"]).join("\n")).toContain("느슨하게");
    expect(followUps(["apps/web/scripts/check_client_bundle.ts"]).join("\n")).toContain("느슨하게");
  });
});

describe("docsPairProblem", () => {
  const claude = "# 제목\n- `.claude/agents/mbti-psychologist.md` — 에이전트\n규칙";
  const agents = "# 제목\n- `.codex/agents/mbti-psychologist.toml` — 에이전트\n규칙";

  test("에이전트 경로 한 줄만 다르면 통과", () => {
    expect(docsPairProblem(claude, agents)).toBeNull();
  });

  test("한쪽에만 줄을 넣으면 걸린다", () => {
    expect(docsPairProblem(`${claude}\n새 규칙`, agents)).toContain("줄 수가 다르다");
  });

  test("다른 줄의 내용이 달라지면 그 줄 번호를 알린다", () => {
    expect(docsPairProblem(claude, agents.replace("규칙", "다른 규칙"))).toContain("3번째");
  });

  test("지금 저장소의 두 파일은 맞는다", () => {
    expect(docsPairProblem(readFileSync(join(ROOT, "CLAUDE.md"), "utf8"), readFileSync(join(ROOT, "AGENTS.md"), "utf8"))).toBeNull();
  });
});

describe("요약", () => {
  const ok = (id: string): StepResult => ({ id, label: id, status: "ok", seconds: 1, detail: "", lines: [] });
  const fail = (id: string, count: number): StepResult => ({ id, label: id, status: "fail", seconds: 2, detail: "종료 코드 1", lines: Array.from({ length: count }, (_, i) => `${id} 실패 줄 ${i}`) });

  test("통과하면 단계마다 한 줄과 판정 한 줄", () => {
    const lines = summarize([ok("typecheck"), ok("test")], []);
    expect(lines).toHaveLength(3);
    expect(lines.at(-1)).toContain("게이트 통과");
  });

  test("실패 줄이 많아도 40줄을 넘지 않고, 판정과 알림은 남는다", () => {
    const lines = summarize([fail("typecheck", 80), ok("lint"), fail("test", 80)], ["알림 하나"]);
    expect(lines.length).toBeLessThanOrEqual(40);
    expect(lines.at(-1)).toContain("게이트 실패: typecheck, test");
    expect(lines).toContain("알림  알림 하나");
    expect(lines.some((line) => line.includes("typecheck 실패 줄 0"))).toBe(true);
    expect(lines.some((line) => line.includes("test 실패 줄 0"))).toBe(true);
  });

  test("실패한 출력에서 볼 만한 줄을 고른다", () => {
    const output = ["bun test v1", "(pass) a", "(fail) b > 값이 같다", "error: expect(received).toBe(expected)", " 660 pass", " 1 fail", " 0 fail"].join("\n");
    expect(failureLines(output)).toEqual(["(fail) b > 값이 같다", "error: expect(received).toBe(expected)", " 1 fail"]);
    expect(failureLines("한 줄\n두 줄\n세 줄", 2)).toEqual(["두 줄", "세 줄"]);
  });
});

describe("화면 확인 도구", () => {
  // bun test 는 *.test.* · *_test.* · *.spec.* · *_spec.* 를 테스트로 안다. 화면 확인 도구가 그 이름이면 테스트 때 브라우저를 띄운다
  test("테스트 러너가 테스트로 아는 이름을 쓰지 않는다", () => {
    const names = readdirSync(join(ROOT, "apps", "web", "scripts", "screen"));
    expect(names.length).toBeGreaterThan(5);
    expect(names.filter((name) => /[._](test|spec)\.[cm]?[jt]sx?$/.test(name))).toEqual([]);
  });
});
