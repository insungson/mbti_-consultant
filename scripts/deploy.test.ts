// deploy/ 의 스크립트와 틀 파일을 훑는다. 실제 배포는 하지 않는다(확인 절차는 deploy/README.md "연습").
import { afterAll, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DEPLOY = join(import.meta.dir, "..", "deploy");
const ENTRY_SCRIPTS = ["events.sh", "host-check.sh", "release.sh", "restart.sh", "rollback.sh", "setup.sh", "status.sh", "tunnel-config.sh", "usage.sh"];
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

  // Tunnel 설정: 포트는 config.sh 한 곳에서 오고, /api/ 가 웹보다 먼저이며, 끝은 404 다 (stage3_plan.md §3.2)
  describe("tunnel-config.sh", () => {
    const run = (...args: string[]) => {
      const env = { ...process.env, PTYPE_CONFIG_LOCAL: "" };
      const result = Bun.spawnSync([join(DEPLOY, "tunnel-config.sh"), ...args], { stdout: "pipe", stderr: "pipe", env });
      return { code: result.exitCode, out: result.stdout.toString(), err: result.stderr.toString() };
    };
    const configValue = (name: string) => new RegExp(`\\$\\{${name}:=([0-9]+)\\}`).exec(readFileSync(join(DEPLOY, "config.sh"), "utf8"))?.[1];

    test("경로 규칙을 config.sh 의 포트로 채운다", () => {
      const { code, out } = run("ptype", "Example.COM");
      expect(code).toBe(0);
      const rules = out.split("\n").filter((line) => /^\s+(- )?(hostname|path|service):/.test(line)).map((line) => line.trim().replace(/^- /, ""));
      expect(rules).toEqual([
        "hostname: example.com",
        "path: ^/api/",
        `service: http://127.0.0.1:${configValue("PTYPE_API_PORT")}`,
        "hostname: example.com",
        `service: http://127.0.0.1:${configValue("PTYPE_WEB_PORT")}`,
        "service: http_status:404",
      ]);
      expect(out).toContain("tunnel: ptype\ncredentials-file: /opt/ptype/tunnel/credentials.json\n");
      expect(out).not.toContain("/etc/cloudflared");
      expect(configValue("PTYPE_API_PORT")).not.toBe(configValue("PTYPE_WEB_PORT"));
    });

    test.each([
      [["ptype"]],
      [["ptype", "https://example.com"]],
      [["ptype", "example.com:443"]],
      [["ptype", "example.com/path"]],
      [["bad name", "example.com"]],
      [["ptype", "example.com", "relative.json"]],
      [["ptype", "example.com", join(DEPLOY, "credentials.json")]],
    ])("틀린 입력 %j 은 아무것도 찍지 않고 멈춘다", (args) => {
      const { code, out } = run(...args);
      expect(code).not.toBe(0);
      expect(out).toBe("");
    });
  });

  // Tunnel 서비스(local.ptype.tunnel): 관리자 권한 · launchd · 네트워크 없이 — 가짜 launchctl · 가짜 cloudflared 로 연습 모드에서 돌린다
  describe("Tunnel 서비스", () => {
    const REPO = join(import.meta.dir, "..");
    const uid = process.getuid?.() ?? 0;
    const made: string[] = [];
    afterAll(() => {
      for (const dir of made) rmSync(dir, { recursive: true, force: true });
    });
    function rehearsal() {
      const dir = mkdtempSync(join(tmpdir(), "ptype-tunnel-"));
      made.push(dir);
      const stub = join(dir, "stub");
      mkdirSync(stub);
      const root = join(dir, "root");
      writeFileSync(
        join(dir, "config.local.sh"),
        `PTYPE_ROOT=${root}\nPTYPE_USER=$(id -un)\nPTYPE_DOMAIN=gui/${uid}\nPTYPE_WEB_PORT=4410\nPTYPE_API_PORT=4411\nPTYPE_TUNNEL_METRICS_PORT=20299\n`,
      );
      writeFileSync(
        join(stub, "launchctl"),
        `#!/bin/sh\necho "$@" >> "${stub}/launchctl.log"\ncase "$1" in\n  print) [ -e "${stub}/loaded.$(basename "$2")" ] ;;\n  bootstrap) touch "${stub}/loaded.$(basename "$3" .plist)" ;;\n  bootout) rm -f "${stub}/loaded.$(basename "$2")" ;;\nesac\n`,
      );
      writeFileSync(
        join(stub, "cloudflared"),
        `#!/bin/sh\ncase "$*" in\n  *"ingress validate"*) [ -z "\${FAKE_VALIDATE_FAIL:-}" ] || exit 1 ;;\nesac\nexit 0\n`,
      );
      chmodSync(join(stub, "launchctl"), 0o755);
      chmodSync(join(stub, "cloudflared"), 0o755);
      writeFileSync(join(dir, "cred.json"), '{"fake":"not-a-real-credential"}\n');
      const env = {
        ...process.env,
        PATH: `${stub}:${process.env.PATH}`,
        PTYPE_CONFIG_LOCAL: join(dir, "config.local.sh"),
        PTYPE_CLOUDFLARED: join(stub, "cloudflared"),
      };
      const sh = (script: string, ...args: string[]) => {
        const result = Bun.spawnSync([join(DEPLOY, script), ...args], { stdout: "pipe", stderr: "pipe", env });
        return { code: result.exitCode, out: result.stdout.toString(), err: result.stderr.toString() };
      };
      const setup = (...args: string[]) => sh("setup.sh", ...args);
      return { dir, stub, root, env, sh, setup, cred: join(dir, "cred.json") };
    }
    const stringsOf = (plist: string, key: string) => {
      const block = new RegExp(`<key>${key}</key>\\s*<array>([\\s\\S]*?)</array>`).exec(plist)?.[1] ?? "";
      return [...block.matchAll(/<string>(.*?)<\/string>/g)].map((m) => m[1]);
    };
    const modeOf = (path: string) => statSync(path).mode & 0o777;

    test("config.sh 에 Tunnel 폴더와 상태 주소 포트가 한 곳에 있다", () => {
      const config = readFileSync(join(DEPLOY, "config.sh"), "utf8");
      expect(config).toMatch(/PTYPE_TUNNEL_DIR:=\$PTYPE_ROOT\/tunnel\}/);
      expect(config).toMatch(/PTYPE_TUNNEL_METRICS_PORT:=20241\}/);
      // 다른 스크립트에 폴더 · 포트를 다시 적지 않는다
      for (const name of [...ENTRY_SCRIPTS, "lib.sh", ...SERVICE_SCRIPTS.map((n) => join("bin", n))]) {
        const text = readFileSync(join(DEPLOY, name), "utf8");
        expect([name, /20241|\/tunnel["/]/.test(text.replace(/\$PTYPE_TUNNEL_DIR/g, ""))]).toEqual([name, false]);
      }
    });

    test("setup.sh tunnel-plist 는 서비스 계정으로, 127.0.0.1 상태 주소와 복사본 실행 파일로 돈다", () => {
      const env = { ...process.env, PTYPE_CONFIG_LOCAL: "" };
      const result = Bun.spawnSync([join(DEPLOY, "setup.sh"), "tunnel-plist"], { stdout: "pipe", stderr: "pipe", env });
      expect(result.exitCode).toBe(0);
      const plist = result.stdout.toString();
      expect(plist).toContain("<string>local.ptype.tunnel</string>");
      expect(plist).toMatch(/<key>UserName<\/key>\s*<string>_ptype<\/string>/);
      expect(plist).toMatch(/<key>RunAtLoad<\/key>\s*<true\/>/);
      expect(plist).toMatch(/<key>KeepAlive<\/key>\s*<true\/>/);
      expect(plist).toMatch(/<key>HOME<\/key>\s*<string>\/opt\/ptype\/run<\/string>/);
      expect(plist).toMatch(/<key>StandardOutPath<\/key>\s*<string>\/opt\/ptype\/logs\/tunnel\.log<\/string>/);
      expect(plist).toMatch(/<key>StandardErrorPath<\/key>\s*<string>\/opt\/ptype\/logs\/tunnel\.log<\/string>/);
      expect(Number(/<key>ExitTimeOut<\/key>\s*<integer>(\d+)</.exec(plist)?.[1])).toBeGreaterThan(30);
      expect(stringsOf(plist, "ProgramArguments")).toEqual([
        "/opt/ptype/bin/cloudflared", "tunnel", "--config", "/opt/ptype/tunnel/config.yml", "--no-autoupdate", "--metrics", "127.0.0.1:20241", "run",
      ]);
    });

    test("tunnel 은 인자를 잘못 주거나 저장소 안의 인증 파일이면 아무것도 만들지 않고 멈춘다", () => {
      const r = rehearsal();
      const cases: [string[], string][] = [
        [["ptype"], "쓰는 법"],
        [["ptype", "https://example.com", r.cred], "사이트 주소"],
        [["bad name", "example.com", r.cred], "Tunnel 이름"],
        [["ptype", "example.com", "relative.json"], "전체 경로"],
        [["ptype", "example.com", join(REPO, "package.json")], "저장소 안"],
      ];
      for (const [args, message] of cases) {
        const result = r.setup("tunnel", ...args);
        expect([args, result.code === 0]).toEqual([args, false]);
        expect([args, result.err.includes(message)]).toEqual([args, true]);
      }
      expect(existsSync(r.root)).toBe(false);
    });

    test("tunnel 은 심볼릭 링크 인증 파일을 거절한다", () => {
      const r = rehearsal();
      expect(r.setup("prepare").code).toBe(0);
      symlinkSync(join(REPO, "package.json"), join(r.dir, "link.json"));
      const result = r.setup("tunnel", "ptype", "example.com", join(r.dir, "link.json"));
      expect(result.code).not.toBe(0);
      expect(result.err).toContain("심볼릭 링크");
      expect(existsSync(join(r.root, "tunnel", "config.yml"))).toBe(false);
    });

    test("운영 모드에서 cloudflared 를 실행하고 bin 에 쓰는 일은 모두 배포하는 계정으로 낮춘다", () => {
      // 관리자 권한 없이는 운영 모드를 돌릴 수 없어, 스크립트 글로 묶는다
      const script = readFileSync(join(DEPLOY, "setup.sh"), "utf8");
      expect(script).toMatch(/as_owner\(\) \{\n  if \$system; then\n    sudo -u "\$OWNER" "\$@"/);
      const body = script.slice(script.indexOf("\ntunnel() {"), script.indexOf("\ntunnel_stop() {"));
      const lines = [...body.split("\n"), ...script.slice(script.indexOf("\nfind_cloudflared() {"), script.indexOf("\nplist_tunnel() {")).split("\n")];
      const touching = lines.filter((l) => !l.trim().startsWith("#") && (/"\$cloudflared"|"\$src"|\$PTYPE_ROOT\/bin\/cloudflared|\$PTYPE_ROOT\/bin"?\/?/.test(l)) && !/say |die |printf |\[ -[dfx]/.test(l) && !l.includes("<string>"));
      expect(touching.length).toBeGreaterThan(4);
      for (const line of touching) expect([line, /as_owner /.test(line)]).toEqual([line, true]);
    });

    test("tunnel 은 파일이 아니거나 빈 인증 파일을 거절한다", () => {
      const r = rehearsal();
      expect(r.setup("prepare").code).toBe(0);
      writeFileSync(join(r.dir, "empty.json"), "");
      for (const bad of [join(r.dir, "empty.json"), r.dir, join(r.dir, "missing.json")]) {
        const result = r.setup("tunnel", "ptype", "example.com", bad);
        expect(result.code).not.toBe(0);
      }
      expect(existsSync(join(r.root, "tunnel", "config.yml"))).toBe(false);
    });

    test("tunnel 은 cloudflared 를 못 찾으면 안내하고 멈춘다", () => {
      const r = rehearsal();
      expect(r.setup("prepare").code).toBe(0);
      const env = { ...r.env, PTYPE_CLOUDFLARED: join(r.dir, "none") };
      const result = Bun.spawnSync([join(DEPLOY, "setup.sh"), "tunnel", "ptype", "example.com", r.cred], { stdout: "pipe", stderr: "pipe", env });
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr.toString()).toContain("cloudflared");
    });

    test("tunnel 은 복사본 · 인증 파일 · 설정 · 로그 · plist 를 두고, 설정은 tunnel-config.sh 와 같은 내용이다", () => {
      const r = rehearsal();
      expect(r.setup("prepare").code).toBe(0);
      const done = r.setup("tunnel", "ptype", "Example.com", r.cred);
      expect(done.err).toBe("");
      expect(done.code).toBe(0);
      const tunnel = join(r.root, "tunnel");
      expect(statSync(join(r.root, "bin", "cloudflared")).mode & 0o111).not.toBe(0);
      expect(modeOf(tunnel)).toBe(0o750);
      expect(modeOf(join(tunnel, "credentials.json"))).toBe(0o640);
      expect(readFileSync(join(tunnel, "credentials.json"), "utf8")).toBe(readFileSync(r.cred, "utf8"));
      expect(existsSync(join(r.root, "logs", "tunnel.log"))).toBe(true);
      expect(modeOf(join(r.root, "logs", "tunnel.log"))).toBe(0o640);
      // 설정: 규칙을 두 곳에 적지 않았다는 것 = 같은 스크립트의 출력과 같다
      const expected = r.sh("tunnel-config.sh", "ptype", "example.com", join(tunnel, "credentials.json"));
      expect(expected.code).toBe(0);
      expect(readFileSync(join(tunnel, "config.yml"), "utf8")).toBe(expected.out);
      expect(modeOf(join(tunnel, "config.yml"))).toBe(0o640);
      // 찍은 글에 인증 파일 내용이 없다
      expect(done.out + done.err).not.toContain("not-a-real-credential");
      // plist
      const plistPath = join(r.root, "launchd", "local.ptype.tunnel.plist");
      const plist = readFileSync(plistPath, "utf8");
      expect(stringsOf(plist, "ProgramArguments")).toEqual([
        join(r.root, "bin", "cloudflared"), "tunnel", "--config", join(tunnel, "config.yml"), "--no-autoupdate", "--metrics", "127.0.0.1:20299", "run",
      ]);
      expect(plist).not.toMatch(/--metrics<\/string>\s*<string>(0\.0\.0\.0|:)/);
      expect(readFileSync(join(r.stub, "launchctl.log"), "utf8")).toContain(`bootstrap gui/${uid} ${plistPath}`);
      // 다음 할 일을 알리되 DNS 는 건드리지 않는다
      expect(done.out).toContain("route dns");
      expect(readFileSync(join(r.stub, "launchctl.log"), "utf8")).not.toContain("route");
    });

    test("tunnel 은 여러 번 실행해도 되고, 인증 파일을 안 주면 있는 것을 쓴다", () => {
      const r = rehearsal();
      expect(r.setup("prepare").code).toBe(0);
      expect(r.setup("tunnel", "ptype", "example.com", r.cred).code).toBe(0);
      const again = r.setup("tunnel", "ptype", "example.com");
      expect(again.err).toBe("");
      expect(again.code).toBe(0);
      // 이미 떠 있던 서비스를 내렸다가 올렸다
      const log = readFileSync(join(r.stub, "launchctl.log"), "utf8");
      expect(log).toContain("bootout");
      expect(log.match(/bootstrap/g)?.length).toBe(2);
      // 인증 파일이 없으면 멈춘다
      rmSync(join(r.root, "tunnel", "credentials.json"));
      const missing = r.setup("tunnel", "ptype", "example.com");
      expect(missing.code).not.toBe(0);
    });

    test("설정이 cloudflared 의 검사를 통과하지 못하면 기존 설정 · 서비스를 그대로 둔다", () => {
      const r = rehearsal();
      expect(r.setup("prepare").code).toBe(0);
      expect(r.setup("tunnel", "ptype", "example.com", r.cred).code).toBe(0);
      const configPath = join(r.root, "tunnel", "config.yml");
      const before = readFileSync(configPath, "utf8");
      const launchBefore = readFileSync(join(r.stub, "launchctl.log"), "utf8");
      const env = { ...r.env, FAKE_VALIDATE_FAIL: "1" };
      const result = Bun.spawnSync([join(DEPLOY, "setup.sh"), "tunnel", "ptype", "other.example.com"], { stdout: "pipe", stderr: "pipe", env });
      expect(result.exitCode).not.toBe(0);
      expect(readFileSync(configPath, "utf8")).toBe(before);
      expect(readFileSync(join(r.stub, "launchctl.log"), "utf8")).toBe(launchBefore);
    });

    test("tunnel-stop 은 Tunnel 서비스만 내리고 plist 를 지우며 설정 · 인증 파일 · 로그는 남긴다", () => {
      const r = rehearsal();
      expect(r.setup("prepare").code).toBe(0);
      expect(r.setup("tunnel", "ptype", "example.com", r.cred).code).toBe(0);
      const stopped = r.setup("tunnel-stop");
      expect(stopped.code).toBe(0);
      expect(existsSync(join(r.root, "launchd", "local.ptype.tunnel.plist"))).toBe(false);
      for (const kept of [join("tunnel", "config.yml"), join("tunnel", "credentials.json"), join("logs", "tunnel.log")]) {
        expect([kept, existsSync(join(r.root, kept))]).toEqual([kept, true]);
      }
      const log = readFileSync(join(r.stub, "launchctl.log"), "utf8");
      expect(log).toContain("bootout gui/" + uid + "/local.ptype.tunnel");
      expect(log).not.toMatch(/local\.ptype\.(api|web|restart|logs)/);
    });

    test("stop 은 Tunnel 이 떠 있으면 그대로 떠 있다고 알리고 건드리지 않는다", () => {
      const r = rehearsal();
      expect(r.setup("prepare").code).toBe(0);
      expect(r.setup("tunnel", "ptype", "example.com", r.cred).code).toBe(0);
      const stopped = r.setup("stop");
      expect(stopped.code).toBe(0);
      expect(stopped.out).toContain("tunnel-stop");
      expect(readFileSync(join(r.stub, "launchctl.log"), "utf8")).not.toContain("bootout");
      expect(existsSync(join(r.root, "launchd", "local.ptype.tunnel.plist"))).toBe(true);
    });

    test("rotate-logs.sh 는 tunnel.log 를 날짜별로 옮기고 오래된 tunnel.log.* 를 지운다", () => {
      const r = rehearsal();
      expect(r.setup("prepare").code).toBe(0);
      const logs = join(r.root, "logs");
      writeFileSync(join(logs, "tunnel.log"), "한 줄\n");
      writeFileSync(join(logs, "tunnel.log.20200101"), "옛것\n");
      writeFileSync(join(logs, "keep.log.20200101"), "모르는 파일\n");
      const old = new Date("2020-01-01T00:00:00Z");
      utimesSync(join(logs, "tunnel.log.20200101"), old, old);
      utimesSync(join(logs, "keep.log.20200101"), old, old);
      const result = Bun.spawnSync([join(DEPLOY, "bin", "rotate-logs.sh")], { stdout: "pipe", stderr: "pipe", env: r.env });
      expect(result.exitCode).toBe(0);
      const files = readdirSync(logs);
      expect(statSync(join(logs, "tunnel.log")).size).toBe(0);
      expect(files.filter((f) => /^tunnel\.log\.\d{8}$/.test(f) && f !== "tunnel.log.20200101")).toHaveLength(1);
      expect(files).not.toContain("tunnel.log.20200101");
      expect(files).toContain("keep.log.20200101");
    });

    test("status.sh 는 등록되지 않은 Tunnel 을 알린다", () => {
      const r = rehearsal();
      const result = r.sh("status.sh");
      expect(result.out).toMatch(/tunnel.*등록되지 않음/);
      expect(result.out).toContain("/ready");
    });

    test("host-check.sh 는 Tunnel 이 등록되지 않았으면 문제로 세지 않고 알림만 한다", () => {
      const r = rehearsal();
      expect(r.setup("prepare").code).toBe(0);
      const result = r.sh("host-check.sh");
      const line = result.out.split("\n").find((l) => l.includes("Tunnel")) ?? "";
      expect(line).toContain("알림");
      expect(line).toContain("등록되지 않");
    });

    test("host-check.sh 는 Tunnel 이 등록되어 있는데 /ready 가 200 이 아니면 확인으로 센다", () => {
      const r = rehearsal();
      expect(r.setup("prepare").code).toBe(0);
      expect(r.setup("tunnel", "ptype", "example.com", r.cred).code).toBe(0);
      // 가짜 launchctl 은 loaded 표시가 있으면 등록된 것으로 답한다. 상태 포트(20299)에는 아무도 듣지 않는다
      const result = r.sh("host-check.sh");
      const line = result.out.split("\n").find((l) => l.includes("Tunnel")) ?? "";
      expect(line).toContain("확인");
    });
  });
});
