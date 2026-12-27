// 실행: 저장소 루트에서 `bun run dev:api` (루트의 .env.local 을 bun 이 읽는다)

import { createHmac } from "node:crypto";
import { join } from "node:path";
import { getPromptVersion, listRequiredEnv, prepareAdvice, streamAdvice } from "@repo/core/chatbot";
import { API_BASE, createApp } from "./app";
import { ConfigError, loadConfig, type Config } from "./config";
import { createEventCounter } from "./events";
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
const eventBurst = createBurstLimiter({ perMinute: chatLimits.events.perIpPerMinute, now });
// 메모리에도 주소 원본을 두지 않는다
const ipKey = (purpose: string, ip: string) =>
  createHmac("sha256", config.sessionSecret).update(`${purpose}:${normalizeIp(ip)}`).digest("hex");

const app = createApp({
  promptVersion: await getPromptVersion(),
  advice: { prepare: prepareAdvice, stream: streamAdvice },
  sessions: createSessionSigner({ secret: config.sessionSecret, ttlSeconds: chatLimits.session.ttlSeconds, now }),
  verifyTurnstile: createTurnstileVerifier({ secret: config.turnstileSecret, hostnames: config.turnstileHostnames }),
  usage: createUsageLimiter({
    path: join(config.dataDir, "usage.sqlite"),
    secret: config.sessionSecret,
    limits: chatLimits.usage,
    now,
  }),
  issueLimit: (ip) => issueBurst.take(ipKey("issue", ip)),
  events: createEventCounter({ path: join(config.dataDir, "events.sqlite"), now }),
  eventLimit: (ip) => eventBurst.take(ipKey("event", ip)),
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
// 멈추라는 신호(배포 · 재부팅)를 받으면 새 요청은 받지 않고, 받던 답변은 끝까지 보낸 뒤 끝낸다.
// 기다리는 시간은 서비스 정의의 ExitTimeOut(30초, deploy/setup.sh)보다 짧게 둔다.
const SHUTDOWN_GRACE_MS = 25_000;
let stopping = false;
function shutdown(): void {
  if (stopping) return;
  stopping = true;
  const giveUp = setTimeout(() => process.exit(0), SHUTDOWN_GRACE_MS);
  void server.stop().then(() => {
    clearTimeout(giveUp);
    process.exit(0);
  });
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

for (const notice of config.notices) console.error(`알림: ${notice}`);
// 주소 이름은 비밀이 아니다. 잘못 적었을 때 로그에서 바로 보이게 남긴다
if (config.turnstileHostnames.length > 0) console.error(`봇 확인을 받아 주는 주소: ${config.turnstileHostnames.join(", ")}`);
console.error(`상담 API 서버: http://${server.hostname}:${server.port}${API_BASE}/health`);
