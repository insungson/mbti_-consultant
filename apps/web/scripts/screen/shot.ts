// 화면을 찍어 눈으로 본다: 고른 주소를 고른 너비로 열어 전체를 찍고, 잣대(audit_script.ts)의 결과도 같이 알린다.
// 실행 (cwd apps/web): bun run screen shot /types/INFP /chat [--width 390,1280] [--device result|empty|under14]
//   --device  기기 저장 값: result 검사를 마친 사람(기본) · empty 처음 온 사람 · under14 만 14세 미만으로 답한 사람
// 찍은 것은 apps/web/.capture/shots/view-*.png 에 남는다. 통과 · 실패를 정하지 않는다(보는 것은 사람 · 에이전트).
import { join } from "node:path";
import { AUDIT_PAGE } from "./audit_script";
import { BASE, launch, SAMPLE_RESULT, sampleConsent, SHOTS, unexpectedProblems } from "./cdp";

const args = process.argv.slice(2);
const option = (flag: string, fallback: string) => (args.includes(flag) ? (args[args.indexOf(flag) + 1] ?? fallback) : fallback);
const paths = args.filter((arg, index) => arg.startsWith("/") && !["--width", "--device"].includes(args[index - 1] ?? ""));
const widths = option("--width", "390").split(",").map(Number).filter((width) => width >= 320 && width <= 2560);
const device = option("--device", "result");
const DEVICES: Record<string, Record<string, unknown>> = {
  empty: {},
  result: { "ptype.result": SAMPLE_RESULT, "ptype.chatConsent": sampleConsent("14plus") },
  under14: { "ptype.result": SAMPLE_RESULT, "ptype.chatConsent": sampleConsent("under14") },
};
if (!paths.length || !widths.length || !DEVICES[device]) {
  console.error("쓰는 법: bun run screen shot <주소 경로…> [--width 390,1280] [--device result|empty|under14]");
  process.exit(2);
}

const page = await launch();
try {
  await page.goto(`${BASE}/privacy`);
  await page.evaluate(
    `localStorage.clear(); sessionStorage.clear(); for (const [k, v] of Object.entries(${JSON.stringify(DEVICES[device])})) localStorage.setItem(k, JSON.stringify(v)); true`,
  );
  for (const width of widths) {
    await page.viewport(width, width >= 768 ? 900 : 844);
    for (const path of paths) {
      await page.goto(`${BASE}${path}`);
      await page.wait(600);
      const name = `view-${path.replace(/[^A-Za-z0-9가-힣]+/g, "_").replace(/^_|_$/g, "") || "home"}-${width}`;
      await page.shot(name, true);
      const issues = await page.evaluate<string[]>(AUDIT_PAGE);
      console.log(`${path} (${width}px, ${device}) → ${join(SHOTS, `${name}.png`)}`);
      console.log(`  잣대: ${issues.length ? issues.join(" | ") : "문제 0건"}`);
    }
  }
  const problems = unexpectedProblems(page);
  console.log(`브라우저가 알린 문제 ${problems.length}건`);
  for (const line of problems.slice(0, 20)) console.log(`  ${line.slice(0, 300)}`);
} finally {
  await page.close();
}
