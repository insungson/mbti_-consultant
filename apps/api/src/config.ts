// 설정은 환경변수로만 읽는다. 없으면 무엇이 없는지 이름만 말하고 멈춘다(값은 찍지 않는다).

import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { TURNSTILE_TEST_SECRET, isHostname, isTurnstileTestSecret } from "./turnstile";

export interface Config {
  host: string;
  port: number;
  /** NODE_ENV=production. 이때는 비밀값이 모두 있어야 한다 */
  production: boolean;
  /** 세션 토큰 서명 · 사용 한도 해시에 쓰는 비밀값 */
  sessionSecret: string;
  turnstileSecret: string;
  /** 봇 확인을 받아 주는 사이트 주소 이름. 비어 있으면 보지 않는다(개발) */
  turnstileHostnames: string[];
  /** 사용 한도 카운터(SQLite)를 두는 폴더 */
  dataDir: string;
  /** 방문자 주소가 실려 오는 헤더 (Tunnel 뒤에서: cf-connecting-ip) */
  clientIpHeader?: string;
  /** 시작할 때 알려 줄 것 (값은 없다) */
  notices: string[];
}

export const DEFAULT_HOST = "127.0.0.1";
export const DEFAULT_PORT = 8787;
export const DEFAULT_DATA_DIR = fileURLToPath(new URL("../.data", import.meta.url));
const MIN_SECRET_LENGTH = 32;

export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`설정을 읽지 못했습니다.\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.name = "ConfigError";
  }
}

/**
 * @param required 제공자를 부르는 데 필요한 환경변수 이름. 제공자 설정(data/ai-providers.json)에서 나온다.
 *   값은 여기서 읽지 않는다. 제공자 호출부(@repo/core/chatbot)가 이름으로 읽는다.
 */
export function loadConfig(env: Record<string, string | undefined>, required: readonly string[]): Config {
  const problems: string[] = [];
  const notices: string[] = [];
  const production = env.NODE_ENV === "production";

  for (const name of required) {
    if (!env[name]?.trim()) problems.push(`${name}: 환경변수가 없습니다`);
  }

  let port = DEFAULT_PORT;
  const rawPort = env.API_PORT?.trim();
  if (rawPort) {
    port = Number(rawPort);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      problems.push("API_PORT: 1 ~ 65535 사이의 정수여야 합니다");
    }
  }

  // 밖에서 바로 닿지 않게 기본은 이 컴퓨터 안에서만 받는다. 밖으로는 Tunnel 이 잇는다(3단계).
  const host = env.API_HOST?.trim() || DEFAULT_HOST;

  let sessionSecret = env.SESSION_SECRET?.trim() ?? "";
  if (sessionSecret && sessionSecret.length < MIN_SECRET_LENGTH) {
    problems.push(`SESSION_SECRET: ${MIN_SECRET_LENGTH}자 이상이어야 합니다`);
  } else if (!sessionSecret) {
    if (production) {
      problems.push("SESSION_SECRET: 환경변수가 없습니다 (운영에서는 꼭 있어야 합니다)");
    } else {
      sessionSecret = randomBytes(32).toString("hex");
      notices.push("SESSION_SECRET 이 없어 이번 실행에만 쓰는 값을 만들었습니다. 서버를 다시 띄우면 세션 토큰과 사용 한도 기록이 처음부터 시작합니다.");
    }
  }

  let turnstileSecret = env.TURNSTILE_SECRET_KEY?.trim() ?? "";
  if (!turnstileSecret) {
    if (production) {
      problems.push("TURNSTILE_SECRET_KEY: 환경변수가 없습니다 (운영에서는 꼭 있어야 합니다)");
    } else {
      turnstileSecret = TURNSTILE_TEST_SECRET;
      notices.push("TURNSTILE_SECRET_KEY 가 없어 Cloudflare 시험용 키(언제나 통과)를 씁니다. 봇을 막지 못합니다.");
    }
  } else if (isTurnstileTestSecret(turnstileSecret)) {
    if (production) problems.push("TURNSTILE_SECRET_KEY: 시험용 키입니다 (운영에서는 실제 키여야 합니다)");
    else notices.push("TURNSTILE_SECRET_KEY 가 Cloudflare 시험용 키입니다. 봇을 막지 못합니다.");
  }

  // 쉼표로 나눈 주소 이름(예: example.com,www.example.com). 운영에서는 꼭 있어야 한다
  let turnstileHostnames = (env.TURNSTILE_HOSTNAMES ?? "")
    .split(",")
    .map((name) => name.trim().toLowerCase())
    .filter((name) => name !== "");
  if (!turnstileHostnames.every(isHostname)) {
    problems.push("TURNSTILE_HOSTNAMES: 주소 이름만 쉼표로 나눠 적습니다 (https:// · 포트 · 경로 없이. 예: example.com)");
  } else if (turnstileHostnames.length === 0) {
    if (production) problems.push("TURNSTILE_HOSTNAMES: 환경변수가 없습니다 (운영에서는 꼭 있어야 합니다. 사이트 주소 이름)");
  } else if (isTurnstileTestSecret(turnstileSecret)) {
    // 시험용 키는 언제나 example.com 이라고 답한다. 견주면 개발에서 아무도 통과하지 못한다
    turnstileHostnames = [];
    notices.push("TURNSTILE_HOSTNAMES 는 시험용 키에서는 보지 않습니다(시험용 키는 주소를 언제나 example.com 으로 답합니다).");
  }

  const clientIpHeader = env.API_CLIENT_IP_HEADER?.trim().toLowerCase() || undefined;
  if (clientIpHeader && !/^[a-z0-9-]+$/.test(clientIpHeader)) {
    problems.push("API_CLIENT_IP_HEADER: 헤더 이름이 아닙니다 (예: cf-connecting-ip)");
  }

  if (problems.length > 0) throw new ConfigError(problems);
  return {
    host,
    port,
    production,
    sessionSecret,
    turnstileSecret,
    turnstileHostnames,
    dataDir: env.API_DATA_DIR?.trim() || DEFAULT_DATA_DIR,
    clientIpHeader,
    notices,
  };
}
