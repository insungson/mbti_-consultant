// 계약 문서를 코드에서 다시 만든다: bun run openapi
// 경로나 스키마를 고치면 이 파일을 돌려 apps/api/openapi.json 을 같이 커밋한다(테스트가 같은지 본다).

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildOpenApiDocument } from "../src/app";

export const OPENAPI_PATH = join(import.meta.dir, "..", "openapi.json");

export function renderOpenApi(): string {
  return `${JSON.stringify(buildOpenApiDocument(), null, 2)}\n`;
}

if (import.meta.main) {
  writeFileSync(OPENAPI_PATH, renderOpenApi());
  console.log(`썼습니다: ${OPENAPI_PATH}`);
}
