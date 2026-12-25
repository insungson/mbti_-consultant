import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const baseConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

/**
 * 개발 서버에서만 /api/* 를 API 서버(apps/api, `bun run dev:api`)로 넘긴다.
 * 운영에서는 Tunnel 이 경로로 나누므로(3단계) 빌드 결과에는 이 규칙이 없다.
 */
export default function nextConfig(phase: string): NextConfig {
  if (phase !== PHASE_DEVELOPMENT_SERVER) return baseConfig;

  const apiOrigin = process.env.API_ORIGIN ?? "http://127.0.0.1:8787";
  return {
    ...baseConfig,
    rewrites: async () => [{ source: "/api/:path*", destination: `${apiOrigin}/api/:path*` }],
  };
}
