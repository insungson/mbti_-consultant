// 빌드 뒤에 돈다(postbuild). 브라우저로 내려가는 묶음(.next/static)에 들어가면 안 되는 것이 없는지 본다.
// - profiles.json 본문: 유형마다 서버에서 그린다(리포트 190KB 를 통째로 내려보내지 않는다)
// - 상담 프롬프트: 서버에만 둔다(docs/plan/architecture.md §3 원칙 3)
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const WEB = join(import.meta.dir, "..");
const DATA = join(WEB, "..", "..", "data");

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]
  );
}

const profiles = JSON.parse(readFileSync(join(DATA, "profiles.json"), "utf-8")) as {
  profiles: Record<string, { mirror: { headline: string }; introduction: string }>;
};
const prompts = JSON.parse(readFileSync(join(DATA, "chatbot-prompts.json"), "utf-8")) as {
  personas: Record<string, { greeting?: string }> | { greeting?: string }[];
};

// 묶음 안에서는 한글이 그대로일 수도, \uXXXX 로 바뀌어 있을 수도 있다
const escaped = (text: string) => [...text].map((ch) => (ch.charCodeAt(0) > 127 ? `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}` : ch)).join("");
const needles: { what: string; text: string }[] = [];
for (const [code, profile] of Object.entries(profiles.profiles)) {
  needles.push({ what: `profiles.json ${code} 거울 문장`, text: profile.mirror.headline });
  needles.push({ what: `profiles.json ${code} 해설`, text: profile.introduction.slice(0, 40) });
}
for (const persona of Object.values(prompts.personas)) {
  if (persona.greeting) needles.push({ what: "chatbot-prompts.json 인사말", text: persona.greeting.slice(0, 30) });
}

const jsFiles = files(join(WEB, ".next", "static")).filter((file) => file.endsWith(".js"));
const found = new Set<string>();
for (const file of jsFiles) {
  const source = readFileSync(file, "utf-8");
  for (const { what, text } of needles) {
    if (source.includes(text) || source.includes(escaped(text))) found.add(`${what} ← ${file.replace(WEB, "apps/web")}`);
  }
}

if (found.size > 0) {
  console.error(`[check_client_bundle] 브라우저 묶음에 들어가면 안 되는 내용이 있다:\n  ${[...found].join("\n  ")}`);
  process.exit(1);
}
console.log(`[check_client_bundle] 브라우저 묶음 ${jsFiles.length}개 · 확인 문구 ${needles.length}개 · 문제 없음`);
