// 화면 확인을 한 번에: 빌드본을 127.0.0.1 에 띄우고 → 고른 확인을 돌리고 → 띄운 서버를 내린다.
// 실행 (cwd apps/web): bun run screen <flow|audit|chat|selftest|speed|all> [--no-build]
//                     bun run screen shot <주소 경로…> [--width 390,1280] [--device result|empty|under14] [--no-build]
//   flow     검사 → 리포트 흐름            audit     대화방 밖 모든 화면 점검 + 잣대 자가 시험
//   chat     상담 화면(정해 둔 응답)과 대화방 점검   selftest  잣대가 결함을 잡는지만
//   speed    속도 수치(재기만 한다)           all       flow + audit + chat (speed 는 따로 부른다)
//   shot     고른 화면을 찍고 잣대 결과를 알린다(보기만 한다 — shot.ts)
// 실제 모델 · API 서버를 부르지 않는다. 이 스크립트가 띄운 프로세스만 내린다(다른 서버는 건드리지 않는다).
// 종료 코드: 0 통과 · 1 문제 있음 · 2 돌리지 못함(포트가 쓰이고 있음 · 빌드 실패 등).
import { mkdirSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { WORK_DIR } from "./cdp";

const HERE = import.meta.dir;
const WEB_DIR = join(HERE, "..", "..");
const PORT = Number(process.env.SCREEN_PORT ?? 4318);
const BASE = `http://127.0.0.1:${PORT}`;
const LOGS = join(WORK_DIR, "logs");

/** 확인 하나: 이름 · 돌릴 파일 · 넘길 값 */
type Check = [name: string, file: string, ...args: string[]];
const GROUPS: Record<string, Check[]> = {
  flow: [["검사 → 리포트 흐름", "flow_assessment.ts"]],
  selftest: [["잣대 자가 시험", "audit_selftest.ts"]],
  audit: [
    ["잣대 자가 시험", "audit_selftest.ts"],
    ["대화방 밖 화면 점검", "audit_pages.ts"],
  ],
  chat: [
    ["상담 화면(정해 둔 응답)", "flow_chat.ts", "mock"],
    ["상담 화면(API 꺼짐)", "flow_chat.ts", "offline"],
    ["대화방 점검", "audit_chat.ts"],
  ],
  speed: [["속도 수치", "speed.ts"]],
  shot: [["화면 찍기", "shot.ts"]],
};
/** 결과를 그대로 보여 주는 것(통과 · 실패 요약이 없는 재기 · 찍기) */
const SHOWS_OUTPUT = ["speed", "shot"];
GROUPS.all = [...GROUPS.flow!, ...GROUPS.audit!, ...GROUPS.chat!];

const args = process.argv.slice(2);
const what = args.find((arg) => !arg.startsWith("--")) ?? "all";
/** shot 에는 뒤의 값(주소 · 너비 · 기기)을 그대로 넘긴다 */
const passThrough = what === "shot" ? args.slice(args.indexOf("shot") + 1).filter((arg) => arg !== "--no-build") : [];
const checks = GROUPS[what]?.map((check): Check => [...check, ...passThrough] as Check);
if (!checks) {
  console.error(`모르는 확인: ${what} (${Object.keys(GROUPS).join(" · ")})`);
  process.exit(2);
}

function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.once("error", () => resolve(false));
    probe.once("listening", () => probe.close(() => resolve(true)));
    probe.listen(port, "127.0.0.1");
  });
}
// 자식 프로세스가 bun · node 를 찾도록 (bun 이 PATH 에 없는 컴퓨터가 있다)
const env = { ...process.env, PATH: `${dirname(process.execPath)}:${process.env.PATH ?? ""}`, NEXT_TELEMETRY_DISABLED: "1" };

async function run(cmd: string[], logName: string, extraEnv: Record<string, string> = {}): Promise<{ code: number; output: string }> {
  const child = Bun.spawn(cmd, { cwd: WEB_DIR, env: { ...env, ...extraEnv }, stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  const output = `${out}${err}`;
  await Bun.write(join(LOGS, `${logName}.log`), output);
  return { code, output };
}

mkdirSync(LOGS, { recursive: true });
if (!(await portFree(PORT))) {
  console.error(`포트 ${PORT} 이 이미 쓰이고 있다. 그 서버는 건드리지 않고 멈춘다 (SCREEN_PORT 로 다른 포트를 고를 수 있다).`);
  process.exit(2);
}
if (!args.includes("--no-build")) {
  console.log("빌드 중…");
  const build = await run([process.execPath, "run", "build"], "build");
  if (build.code !== 0) {
    console.error(`빌드 실패 (전체 출력: ${join(LOGS, "build.log")})`);
    console.error(build.output.trim().split("\n").slice(-15).join("\n"));
    process.exit(2);
  }
}

const server = Bun.spawn(["node", "node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(PORT)], {
  cwd: WEB_DIR,
  env,
  stdout: Bun.file(join(LOGS, "server.log")),
  stderr: Bun.file(join(LOGS, "server.log")),
});
let exitCode = 0;
try {
  let up = false;
  for (let i = 0; i < 150 && !up; i += 1) {
    await Bun.sleep(200);
    up = await fetch(`${BASE}/privacy`).then((response) => response.ok, () => false);
    if (server.exitCode !== null) break;
  }
  if (!up) {
    console.error(`빌드본이 뜨지 않았다 (${join(LOGS, "server.log")})`);
    exitCode = 2;
  } else {
    console.log(`빌드본 ${BASE} (pid ${server.pid})\n`);
    for (const [name, file, ...rest] of checks) {
      const started = Date.now();
      const logName = [file.replace(/\.ts$/, ""), ...rest].join("-");
      const result = await run([process.execPath, join(HERE, file), ...rest], logName, { BASE });
      const lines = result.output.trim().split("\n");
      const seconds = ((Date.now() - started) / 1000).toFixed(0);
      if (SHOWS_OUTPUT.includes(what)) {
        console.log(result.output.trim());
      } else {
        // 요약 줄(맨 끝)과 실패한 줄만 보여 준다. 전체는 로그 파일에 있다
        const summary = lines.filter((line) => /^(\[[a-z]+\] )?(확인|화면 상태|넣은 결함|브라우저가 알린 문제) /.test(line.trim())).join(" / ");
        console.log(`${result.code === 0 ? "OK  " : "FAIL"} ${name} (${seconds}초) — ${summary || lines.at(-1)}`);
        if (result.code !== 0) {
          const fails = lines.filter((line) => line.startsWith("FAIL") || /error|Error|그만둠/.test(line)).slice(0, 12);
          for (const line of fails) console.log(`       ${line.slice(0, 260)}`);
          console.log(`       전체 출력: ${join(LOGS, `${logName}.log`)}`);
        }
      }
      if (result.code !== 0) exitCode = Math.max(exitCode, 1);
    }
  }
} finally {
  server.kill();
  await server.exited;
}
console.log(`\n${exitCode === 0 ? "화면 확인 통과" : exitCode === 1 ? "화면 확인에서 문제가 나왔다" : "화면 확인을 돌리지 못했다"} · 스크린샷 ${join(WORK_DIR, "shots")}`);
process.exit(exitCode);
