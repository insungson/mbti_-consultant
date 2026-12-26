// 실행: 저장소 루트에서 `bun run dev:api` (루트의 .env.local 을 bun 이 읽는다)

import { createHmac } from "node:crypto";
import { join } from "node:path";
import { getPromptVersion, listRequiredEnv, prepareAdvice, streamAdvice } from "@repo/core/chatbot";
import { API_BASE, createApp } from "./app";
import { ConfigError, loadConfig, type Config } from "./config";
import { chatLimits } from "./limits";
import { createSessionSigner } from "./session";
import { createTurnstileVerifier } from "./turnstile";
import { createBurstLimiter, createUsageLimiter, normalizeIp } from "./usage";

let config: Config;
try {
  config = loadConfig(process.env, await listRequiredEnv());
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  console.error(error.message);
  process.exit(1);
}

const now = () => new Date();
const issueBurst = createBurstLimiter({ perMinute: chatLimits.session.issuePerIpPerMinute, now });

const app = createApp({
  promptVersion: await getPromptVersion(),
  advice: { prepare: prepareAdvice, stream: streamAdvice },
  sessions: createSessionSigner({ secret: config.sessionSecret, ttlSeconds: chatLimits.session.ttlSeconds, now }),
  verifyTurnstile: createTurnstileVerifier({ secret: config.turnstileSecret }),
  usage: createUsageLimiter({
    path: join(config.dataDir, "usage.sqlite"),
    secret: config.sessionSecret,
    limits: chatLimits.usage,
    now,
  }),
  // 메모리에도 주소 원본을 두지 않는다
  issueLimit: (ip) =>
    issueBurst.take(createHmac("sha256", config.sessionSecret).update(`issue:${normalizeIp(ip)}`).digest("hex")),
  clientIpHeader: config.clientIpHeader,
  log: (line) => console.log(line),
});

const server = Bun.serve({
  hostname: config.host,
  port: config.port,
  fetch: (request, bunServer) => app.fetch(request, { ip: bunServer.requestIP(request)?.address }),
  // 답변이 오는 동안 연결이 조용할 수 있다. 제공자 제한 시간(첫 글자 15초 · 전체 60초)보다 길게 둔다.
  idleTimeout: 90,
});
for (const notice of config.notices) console.error(`알림: ${notice}`);
console.error(`상담 API 서버: http://${server.hostname}:${server.port}${API_BASE}/health`);
