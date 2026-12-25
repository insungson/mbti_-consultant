// 실행: 저장소 루트에서 `bun run dev:api` (루트의 .env.local 을 bun 이 읽는다)

import { getPromptVersion } from "@repo/core/chatbot";
import { API_BASE, createApp } from "./app";
import { ConfigError, loadConfig, type Config } from "./config";

let config: Config;
try {
  config = loadConfig(process.env);
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  console.error(error.message);
  process.exit(1);
}

const app = createApp({
  promptVersion: await getPromptVersion(),
  log: (line) => console.log(line),
});

const server = Bun.serve({ hostname: config.host, port: config.port, fetch: app.fetch });
console.error(`상담 API 서버: http://${server.hostname}:${server.port}${API_BASE}/health`);
