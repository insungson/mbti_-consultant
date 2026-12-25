// 실행: 저장소 루트에서 `bun run dev:api` (루트의 .env.local 을 bun 이 읽는다)

import { getPromptVersion, listRequiredEnv, prepareAdvice, streamAdvice } from "@repo/core/chatbot";
import { API_BASE, createApp } from "./app";
import { ConfigError, loadConfig, type Config } from "./config";

let config: Config;
try {
  config = loadConfig(process.env, await listRequiredEnv());
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  console.error(error.message);
  process.exit(1);
}

const app = createApp({
  promptVersion: await getPromptVersion(),
  advice: { prepare: prepareAdvice, stream: streamAdvice },
  log: (line) => console.log(line),
});

const server = Bun.serve({
  hostname: config.host,
  port: config.port,
  fetch: app.fetch,
  // 답변이 오는 동안 연결이 조용할 수 있다. 제공자 제한 시간(첫 글자 15초 · 전체 60초)보다 길게 둔다.
  idleTimeout: 90,
});
console.error(`상담 API 서버: http://${server.hostname}:${server.port}${API_BASE}/health`);
