import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { PUBLIC_ASSET_CACHE, PUBLIC_ASSET_FOLDERS, securityHeaders } from "./lib/securityHeaders";
import { readSiteEnv } from "./lib/siteEnv";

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
 * 모든 응답에 보안 머리를 붙이고(lib/securityHeaders.ts), public/ 의 그림에 캐시 시간을 준다.
 * 화면과 /_next/static 의 캐시 머리는 Next.js 가 정한 것을 그대로 둔다.
 */
function headerRules(dev: boolean): NonNullable<NextConfig["headers"]> {
  const { indexable } = readSiteEnv(process.env);
  return async () => [
    { source: "/:path*", headers: securityHeaders({ dev, indexable }) },
    {
      source: `/:folder(${PUBLIC_ASSET_FOLDERS.join("|")})/:file*`,
      headers: [{ key: "Cache-Control", value: PUBLIC_ASSET_CACHE }],
    },
  ];
}

/**
 * 개발 서버에서만 /api/* 를 API 서버(apps/api, `bun run dev:api`)로 넘긴다.
 * 운영에서는 Tunnel 이 경로로 나누므로(3단계) 빌드 결과에는 이 규칙이 없다.
 */
export default function nextConfig(phase: string): NextConfig {
  if (phase !== PHASE_DEVELOPMENT_SERVER) return { ...baseConfig, headers: headerRules(false) };

  const apiOrigin = process.env.API_ORIGIN ?? "http://127.0.0.1:8787";
  return {
    ...baseConfig,
    headers: headerRules(true),
    rewrites: async () => [{ source: "/api/:path*", destination: `${apiOrigin}/api/:path*` }],
  };
}
