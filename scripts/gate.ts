// 게이트: `bun run check` 의 단계를 하나씩 돌려 짧은 요약만 보여 준다(전체 출력은 .gate/ 에 둔다).
// 실행 (저장소 루트): bun run gate [--full] [--only typecheck,test] [--base <ref>] [--list]
//   --full  바뀐 파일과 상관없이 웹 빌드까지 돈다      --only  고른 단계만
//   --base  바뀐 파일을 견줄 기준(기본 main)            --list  돌릴 단계와 알림만 찍고 끝낸다
// 종료 코드: 0 통과 · 1 실패한 단계가 있음 · 2 단계를 돌리지 못함.
// 단계 하나가 실패해도 나머지를 끝까지 돌린다 — 한 번에 고칠 것을 다 보기 위해서다.
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const LOG_DIR = join(ROOT, ".gate");
const MAX_SUMMARY_LINES = 40;

export interface Step {
  id: string;
  label: string;
  /** 돌릴 명령. 없으면 이 파일 안에서 본다(docs-pair) */
  cmd?: string[];
}

/** `bun run check` 와 같은 단계. 순서도 같다 */
export const STEPS: Step[] = [
  { id: "typecheck", label: "타입 검사", cmd: ["bun", "run", "typecheck"] },
  { id: "lint", label: "린트", cmd: ["bun", "run", "lint"] },
  { id: "test", label: "테스트", cmd: ["bun", "test"] },
  { id: "report-copy", label: "리포트 문구 점검", cmd: ["python3", "scripts/check_report_copy.py", "data/profiles.json"] },
  { id: "chat-replies", label: "상담 답변 점검(본보기)", cmd: ["python3", "scripts/check_chat_replies.py", "--examples"] },
  { id: "docs-pair", label: "CLAUDE.md ↔ AGENTS.md" },
  { id: "build", label: "웹 빌드 + 묶음 · 글꼴 점검", cmd: ["bun", "run", "build"] },
];

/** 웹 빌드 결과를 바꿀 수 있는 경로 (웹은 data 와 core 를 읽는다) */
const BUILD_PATHS = ["apps/web/", "packages/core/", "data/", "docs/design/tokens.json", "package.json", "bun.lock"];
/** 빌드에 들어가지 않는 웹 쪽 파일 */
const NOT_BUILT = [/^apps\/web\/test\//, /^apps\/web\/scripts\/screen\//, /\.md$/];

/** 바뀐 파일을 보고 돌릴 단계를 고른다. 빌드는 웹에 닿는 것이 바뀌었을 때만(또는 --full) */
export function selectSteps(changed: string[], options: { full?: boolean; only?: string[] } = {}): string[] {
  if (options.only?.length) return STEPS.map((step) => step.id).filter((id) => options.only!.includes(id));
  const touchesBuild = changed.some((file) => BUILD_PATHS.some((prefix) => file.startsWith(prefix)) && !NOT_BUILT.some((pattern) => pattern.test(file)));
  return STEPS.map((step) => step.id).filter((id) => id !== "build" || options.full || touchesBuild);
}

interface FollowUp {
  id: string;
  /** 이 가운데 하나라도 바뀌었을 때 */
  when: RegExp[];
  /** 이것들이 모두 같이 바뀌었으면 알리지 않는다 */
  unless?: string[];
  note: string;
}
/**
 * 테스트가 잡아 주지 못하는 "같이 볼 것". 막지는 않고 알리기만 한다 — 판단은 검토에서 한다.
 * (openapi.json · chat-display.json 은 테스트가 원본과 같은지 보므로 여기 없다.)
 */
export const FOLLOW_UPS: FollowUp[] = [
  {
    id: "privacy",
    when: [
      /^apps\/api\/src\/(log|usage|events)\.ts$/,
      /^apps\/web\/lib\/(storage|chatStorage|securityHeaders|track)\.ts$/,
      /^packages\/core\/src\/analytics\//,
      /^data\/ai-providers\.json$/,
    ],
    unless: ["data/privacy.json", "docs/plan/privacy_review.md"],
    note: "기기 저장 · 로그 · 제공자 · 분석 이벤트 · CSP 쪽이 바뀌었다 → 개인정보 안내 문장(data/privacy.json)과 사실 확인표(docs/plan/privacy_review.md)를 같이 봤는지",
  },
  {
    id: "analytics-order",
    when: [/^packages\/core\/src\/analytics\//],
    unless: ["apps/web/lib/track.ts"],
    note: "분석 이벤트 정의가 바뀌었다 → 웹의 apps/web/lib/track.ts 도 맞췄는지(정의 → 웹 순)",
  },
  {
    id: "deploy-rehearsal",
    when: [/^deploy\/.*\.sh$/],
    note: "배포 스크립트가 바뀌었다 → 저장소 밖 연습 폴더에서 돌려 봤는지(deploy/README.md 의 연습 절)",
  },
  {
    id: "share-images",
    when: [/^data\/flowers\.json$/, /^docs\/design\/tokens\.json$/, /^apps\/web\/components\/Flower\.tsx$/],
    note: "이름 · 꽃 · 색 쪽이 바뀌었다 → 공유 미리보기 그림을 다시 만들었는지(bun run --cwd apps/web share-images)",
  },
  {
    id: "protected",
    when: [/^evals\/chatbot\/(scenarios|rubric)\.json$/, /^evals\/chatbot\/results\//, /^scripts\/check_.*\.py$/, /^data\/(chat-limits|ai-providers|chatbot-prompts)\.json$/],
    note: "평가 세트 · 채점표 · 점검 스크립트 · 한도 · 평가 조건 · 상담 프롬프트가 바뀌었다 → 사용자가 요청한 변경인지(검사를 통과시키려고 고친 것이 아닌지)",
  },
  {
    id: "tests-touched",
    when: [/\.test\.ts$/, /^apps\/web\/scripts\/(check_client_bundle|screen\/audit_script)\.ts$/, /^scripts\/gate\.ts$/],
    note: "테스트 · 점검 도구가 바뀌었다 → 기준을 느슨하게 한 곳이 없는지(지운 확인 · 건너뛰기 · 올린 한도)",
  },
];

export function followUps(changed: string[]): string[] {
  return FOLLOW_UPS.filter((rule) => changed.some((file) => rule.when.some((pattern) => pattern.test(file))) && !(rule.unless && rule.unless.every((file) => changed.includes(file)))).map(
    (rule) => rule.note,
  );
}

/** CLAUDE.md 와 AGENTS.md 는 콘텐츠 에이전트 파일 경로 한 줄만 다르다. 어긋났으면 까닭을 돌려준다 */
export function docsPairProblem(claude: string, agents: string): string | null {
  const a = claude.split("\n");
  const b = agents.split("\n");
  if (a.length !== b.length) return `줄 수가 다르다 (CLAUDE.md ${a.length} · AGENTS.md ${b.length}) — 한쪽에만 넣은 줄이 있다`;
  const differing = a.flatMap((line, index) => (line === b[index] ? [] : [index]));
  const allowed = (index: number) => a[index]!.includes("mbti-psychologist") && b[index]!.includes("mbti-psychologist");
  const extra = differing.filter((index) => !allowed(index));
  if (extra.length) return `두 파일이 다른 줄: ${extra.slice(0, 5).map((index) => index + 1).join(", ")}번째 (콘텐츠 에이전트 경로 줄만 달라야 한다)`;
  return null;
}

/** 실패한 단계의 출력에서 볼 만한 줄만 고른다 */
export function failureLines(output: string, max = 6): string[] {
  const lines = output.split("\n").map((line) => line.trimEnd()).filter((line) => line.trim());
  const telling = lines.filter((line) => /\(fail\)|error|Error|✗|FAIL|실패|^\s*\d+ fail/.test(line) && !/^\s*0 fail/.test(line));
  return (telling.length ? telling.slice(0, max) : lines.slice(-max)).map((line) => line.slice(0, 220));
}

export interface StepResult {
  id: string;
  label: string;
  /** ok 통과 · fail 실패 · error 돌리지 못함 */
  status: "ok" | "fail" | "error";
  seconds: number;
  detail: string;
  lines: string[];
}

/** 요약은 정해 둔 줄 수를 넘지 않는다 — 넘치면 실패 줄부터 줄인다 */
export function summarize(results: StepResult[], notes: string[], maxLines = MAX_SUMMARY_LINES): string[] {
  const mark = { ok: "OK  ", fail: "FAIL", error: "ERR " } as const;
  const heads = results.map((result) => `${mark[result.status]} ${result.label} (${result.seconds}초)${result.detail ? ` — ${result.detail}` : ""}`);
  const failed = results.filter((result) => result.status !== "ok");
  const verdict =
    failed.length === 0 ? `게이트 통과 (${results.length}단계)` : `게이트 실패: ${failed.map((result) => result.id).join(", ")} (전체 출력 .gate/<단계>.log)`;
  const noteLines = notes.map((note) => `알림  ${note}`);
  const fixed = heads.length + noteLines.length + 1;
  let room = Math.max(0, maxLines - fixed);
  const out: string[] = [];
  results.forEach((result, index) => {
    out.push(heads[index]!);
    if (result.status === "ok") return;
    const share = Math.min(result.lines.length, Math.floor(room / Math.max(1, failed.length - failed.indexOf(result))));
    for (const line of result.lines.slice(0, share)) out.push(`       ${line}`);
    room -= share;
  });
  return [...out, ...noteLines, verdict].slice(0, Math.max(maxLines, fixed));
}

function git(args: string[]): string[] {
  const result = Bun.spawnSync(["git", ...args], { cwd: ROOT, stdout: "pipe", stderr: "ignore" });
  return result.exitCode === 0 ? result.stdout.toString().split("\n").filter(Boolean) : [];
}
/** 기준(main)에서 갈라진 뒤 바뀐 것 + 아직 커밋하지 않은 것 + 새 파일 */
export function changedFiles(base = "main"): string[] {
  const sinceBase = git(["rev-parse", "--verify", "--quiet", base]).length ? git(["diff", "--name-only", `${base}...HEAD`]) : [];
  return [...new Set([...sinceBase, ...git(["diff", "--name-only", "HEAD"]), ...git(["ls-files", "--others", "--exclude-standard"])])].sort();
}

async function runStep(step: Step, env: Record<string, string | undefined>): Promise<StepResult> {
  const started = Date.now();
  const done = (status: StepResult["status"], detail: string, lines: string[] = []): StepResult => ({
    id: step.id,
    label: step.label,
    status,
    seconds: Math.round((Date.now() - started) / 1000),
    detail,
    lines,
  });
  if (step.id === "docs-pair") {
    const problem = docsPairProblem(readFileSync(join(ROOT, "CLAUDE.md"), "utf8"), readFileSync(join(ROOT, "AGENTS.md"), "utf8"));
    return problem ? done("fail", problem) : done("ok", "한 줄만 다르다");
  }
  try {
    const child = Bun.spawn(step.cmd!, { cwd: ROOT, env, stdout: "pipe", stderr: "pipe" });
    const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
    const output = `${out}${err}`;
    await Bun.write(join(LOG_DIR, `${step.id}.log`), output);
    if (code === 127) return done("error", "명령을 찾지 못했다", failureLines(output));
    if (code !== 0) return done("fail", `종료 코드 ${code}`, failureLines(output));
    const passed = step.id === "test" ? output.match(/^\s*(\d+) pass/m)?.[1] : undefined;
    return done("ok", passed ? `${passed} pass` : "");
  } catch (error) {
    return done("error", `돌리지 못했다: ${error instanceof Error ? error.message : String(error)}`);
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const value = (flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
  const changed = changedFiles(value("--base") ?? "main");
  const only = value("--only")?.split(",").map((id) => id.trim()).filter(Boolean);
  const unknown = (only ?? []).filter((id) => !STEPS.some((step) => step.id === id));
  if (unknown.length) {
    console.error(`모르는 단계: ${unknown.join(", ")} (${STEPS.map((step) => step.id).join(" · ")})`);
    process.exit(2);
  }
  const selected = selectSteps(changed, { full: args.includes("--full"), only });
  const notes = followUps(changed);
  if (args.includes("--list")) {
    console.log(`바뀐 파일 ${changed.length}개 · 돌릴 단계: ${selected.join(", ")}`);
    for (const note of notes) console.log(`알림  ${note}`);
    process.exit(0);
  }
  mkdirSync(LOG_DIR, { recursive: true });
  // 자식 프로세스가 bun 을 찾도록 (bun 이 PATH 에 없는 컴퓨터가 있다)
  const env = { ...process.env, PATH: `${dirname(process.execPath)}:${process.env.PATH ?? ""}` };
  const results: StepResult[] = [];
  for (const id of selected) results.push(await runStep(STEPS.find((step) => step.id === id)!, env));
  if (!selected.includes("build") && !only?.length) notes.unshift("웹에 닿는 파일이 바뀌지 않아 빌드는 돌리지 않았다(--full 로 돌릴 수 있다)");
  console.log(summarize(results, notes).join("\n"));
  process.exit(results.some((result) => result.status === "error") ? 2 : results.some((result) => result.status === "fail") ? 1 : 0);
}
