// deploy/ 의 스크립트와 틀 파일을 훑는다. 실제 배포는 하지 않는다(확인 절차는 deploy/README.md "연습").
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const DEPLOY = join(import.meta.dir, "..", "deploy");
const ENTRY_SCRIPTS = ["events.sh", "host-check.sh", "release.sh", "restart.sh", "rollback.sh", "setup.sh", "status.sh", "usage.sh"];
const BASH_SCRIPTS = ["config.sh", "lib.sh", ...ENTRY_SCRIPTS];
const SERVICE_SCRIPTS = readdirSync(join(DEPLOY, "bin")).filter((name) => name.endsWith(".sh"));
const ENV_EXAMPLES = ["production.env.example", "build.env.example"];

function parses(shell: string, file: string): string {
  const result = Bun.spawnSync([shell, "-n", file], { stderr: "pipe" });
  return result.exitCode === 0 ? "" : result.stderr.toString();
}

describe("deploy 스크립트", () => {
  test.each(BASH_SCRIPTS)("%s 는 bash 문법에 맞는다", (name) => {
    expect(parses("/bin/bash", join(DEPLOY, name))).toBe("");
  });

  // 서비스가 실행하는 스크립트와 config.sh 는 /bin/sh 로도 읽힌다
  test.each(["config.sh", ...SERVICE_SCRIPTS.map((name) => join("bin", name))])("%s 는 sh 문법에 맞는다", (name) => {
    expect(parses("/bin/sh", join(DEPLOY, name))).toBe("");
  });

  test("실행하는 스크립트에 실행 권한이 있다(없으면 launchd 가 띄우지 못한다)", () => {
    const files = [...ENTRY_SCRIPTS, ...SERVICE_SCRIPTS.map((name) => join("bin", name))];
    expect(SERVICE_SCRIPTS).toEqual(expect.arrayContaining(["run-api.sh", "run-web.sh", "rotate-logs.sh"]));
    for (const name of files) {
      expect([name, (statSync(join(DEPLOY, name)).mode & 0o111) !== 0]).toEqual([name, true]);
    }
  });

  // 공개 저장소다. 틀 파일에는 이름만 있어야 한다.
  test.each(ENV_EXAMPLES)("%s 에는 값이 없다", (name) => {
    const lines = readFileSync(join(DEPLOY, name), "utf8").split("\n");
    const filled = lines.filter((line) => line.trim() !== "" && !line.startsWith("#") && !/^[A-Z][A-Z0-9_]*=$/.test(line));
    expect(filled).toEqual([]);
  });

  test("API 실행 스크립트는 운영 모드와 듣는 주소를 스스로 정한다", () => {
    const script = readFileSync(join(DEPLOY, "bin", "run-api.sh"), "utf8");
    const loaded = script.indexOf('done < "$PTYPE_ENV_FILE"');
    expect(loaded).toBeGreaterThan(0);
    // 운영 값 파일을 읽은 뒤에 덮어써야 파일의 값이 이기지 못한다
    expect(script.indexOf("export NODE_ENV=production")).toBeGreaterThan(loaded);
    expect(script.indexOf("export API_HOST=127.0.0.1")).toBeGreaterThan(loaded);
    // 운영 값 파일을 명령으로 실행하지 않는다
    expect(script).not.toMatch(/^\s*(\.|source)\s+"?\$PTYPE_ENV_FILE/m);
  });

  test("웹 실행 스크립트는 127.0.0.1 에서만 듣고 운영 값 파일을 읽지 않는다", () => {
    const script = readFileSync(join(DEPLOY, "bin", "run-web.sh"), "utf8");
    expect(script).toContain("next start -H 127.0.0.1");
    expect(script).not.toContain("PTYPE_ENV_FILE");
  });
});
