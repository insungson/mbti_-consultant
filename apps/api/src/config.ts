// 설정은 환경변수로만 읽는다. 없으면 무엇이 없는지 이름만 말하고 멈춘다(값은 찍지 않는다).

export interface Config {
  host: string;
  port: number;
}

/**
 * 시작할 때 있어야 하는 환경변수.
 * 값은 여기서 읽지 않는다. 제공자 호출부(@repo/core/chatbot)가 이름으로 읽는다.
 */
export const REQUIRED_ENV = ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN"] as const;

export const DEFAULT_HOST = "127.0.0.1";
export const DEFAULT_PORT = 8787;

export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`설정을 읽지 못했습니다.\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.name = "ConfigError";
  }
}

export function loadConfig(env: Record<string, string | undefined>): Config {
  const problems: string[] = [];

  for (const name of REQUIRED_ENV) {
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

  if (problems.length > 0) throw new ConfigError(problems);
  return { host, port };
}
