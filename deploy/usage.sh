#!/bin/bash
# 상담 사용량 보기: deploy/usage.sh [--days 7]   (읽기만 한다. 관리자 그룹 계정으로 실행)
# 요청 로그(api.log)에서 날짜별 요청 수 · 답한 수 · 한도에 걸린 수 · 제공자 실패 · 토큰 수를 센다.
set -euo pipefail

REPO=$(cd "$(dirname "$0")/.." && pwd -P)
. "$REPO/deploy/config.sh"
. "$REPO/deploy/lib.sh"

current=$(link_target current)
[ -n "$current" ] || die "릴리스가 없습니다 (deploy/release.sh)"
[ -x "$PTYPE_ROOT/bin/bun" ] || die "실행 파일이 없습니다: $PTYPE_ROOT/bin/bun (deploy/release.sh 가 둔다)"

cd "$PTYPE_ROOT/releases/$current"
BUN_RUNTIME_TRANSPILER_CACHE_PATH=0 exec "$PTYPE_ROOT/bin/bun" apps/api/scripts/log_report.ts --dir "$PTYPE_LOG_DIR" "$@"
