// 빌드 뒤에 돈다(postbuild). 브라우저로 내려가는 묶음(.next/static)에 들어가면 안 되는 것이 없는지 본다.
// - profiles.json 본문: 유형마다 서버에서 그린다(리포트 190KB 를 통째로 내려보내지 않는다)
// - 상담 프롬프트: 서버에만 둔다(docs/plan/architecture.md §3 원칙 3)
//   · 프롬프트 본문(상담사 지침 · 공통 규칙 · 점검표 · 위기 대응 규칙 · 예시 대화 · 고정 안내)
//   · 인사말: 화면에 보이는 글이지만 서버 컴포넌트가 속성으로 내려 준다(lib/chatDisplay.ts).
//     묶음에 있으면 브라우저 쪽 컴포넌트가 상담 데이터 파일을 통째로 읽었다는 뜻이다
// 위기 키워드와 상담 자원은 브라우저에 있어도 된다(서버에 닿지 못해도 위기 안내를 띄운다, stage2_plan.md P4).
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
  shared: {
    rulePriority: string;
    conversationFlow: string[];
    guardrails: string[];
    finalChecklist: string[];
    contextTemplate: string;
    crisisProtocol: { responseRules: string[]; fallbackMessage: string };
  };
  personas: Record<
    string,
    { greeting?: string; systemPrompt: string; role: string; tone: string; exampleDialogue: { user?: string; assistant?: string }[] }
  >;
};

// 묶음 안에서는 한글이 그대로일 수도, \uXXXX 로 바뀌어 있을 수도 있다
const escaped = (text: string) => [...text].map((ch) => (ch.charCodeAt(0) > 127 ? `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}` : ch)).join("");
const needles: { what: string; text: string }[] = [];
for (const [code, profile] of Object.entries(profiles.profiles)) {
  needles.push({ what: `profiles.json ${code} 거울 문장`, text: profile.mirror.headline });
  needles.push({ what: `profiles.json ${code} 해설`, text: profile.introduction.slice(0, 40) });
}
for (const [id, persona] of Object.entries(prompts.personas)) {
  if (persona.greeting) needles.push({ what: "chatbot-prompts.json 인사말", text: persona.greeting.slice(0, 30) });
  // 지침은 길어서 앞 · 가운데 · 끝의 세 군데를 본다
  const { systemPrompt } = persona;
  for (const at of [0, Math.floor(systemPrompt.length / 2), systemPrompt.length - 40]) {
    needles.push({ what: `chatbot-prompts.json ${id} 상담사 지침`, text: systemPrompt.slice(at, at + 40) });
  }
  needles.push({ what: `chatbot-prompts.json ${id} 역할`, text: persona.role });
  needles.push({ what: `chatbot-prompts.json ${id} 말투`, text: persona.tone });
  for (const example of persona.exampleDialogue) {
    for (const line of [example.user, example.assistant]) {
      if (line) needles.push({ what: `chatbot-prompts.json ${id} 예시 대화`, text: line.slice(0, 40) });
    }
  }
}
const { shared } = prompts;
const sharedLines: [string, string[]][] = [
  ["규칙 우선순위", [shared.rulePriority]],
  ["대화 흐름", shared.conversationFlow],
  ["금지선", shared.guardrails],
  ["점검표", shared.finalChecklist],
  ["맥락 틀", [shared.contextTemplate]],
  ["위기 대응 규칙", shared.crisisProtocol.responseRules],
  ["고정 안내", [shared.crisisProtocol.fallbackMessage]],
];
for (const [what, lines] of sharedLines) {
  for (const line of lines) needles.push({ what: `chatbot-prompts.json ${what}`, text: line.slice(0, 40) });
}
// 짧은 글은 우연히 겹칠 수 있다. 확인 문구로 쓰지 못할 만큼 짧으면 여기서 멈춘다
const tooShort = needles.filter(({ text }) => text.length < 12);
if (tooShort.length > 0) {
  console.error(`[check_client_bundle] 확인 문구가 너무 짧다:\n  ${tooShort.map(({ what, text }) => `${what}: ${text}`).join("\n  ")}`);
  process.exit(1);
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
// 미리 받는 글꼴 조각 수. Next 는 미리 받을 글꼴 파일 이름에 ".p." 를 넣는다(16.5 기준. 이름 규칙이 바뀌면 이 확인은 조용히 통과한다).
// 한글 조각이 여기에 끼면 모든 화면이 쓰지 않는 글꼴까지 먼저 받는다(굵기를 둘 준 고운바탕에서 93개 · 1.4MB 였다, app/fonts.ts).
const MAX_PRELOADED_FONTS = 4;
const fontFiles = files(join(WEB, ".next", "static", "media")).filter((file) => file.endsWith(".woff2"));
const preloaded = fontFiles.filter((file) => /\.p\.[^/]*\.woff2$/.test(file));
if (preloaded.length > MAX_PRELOADED_FONTS) {
  console.error(
    `[check_client_bundle] 미리 받는 글꼴 조각이 ${preloaded.length}개다(${MAX_PRELOADED_FONTS}개까지). app/fonts.ts 에서 한글 글꼴의 preload 를 본다`,
  );
  process.exit(1);
}

console.log(
  `[check_client_bundle] 브라우저 묶음 ${jsFiles.length}개 · 확인 문구 ${needles.length}개 · 글꼴 조각 ${fontFiles.length}개(미리 받기 ${preloaded.length}개) · 문제 없음`,
);
