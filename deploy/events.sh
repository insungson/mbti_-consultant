#!/bin/bash
# 분석 이벤트 횟수 보기: deploy/events.sh [--days 7] [--daily]   (읽기만 한다. 관리자 그룹 계정으로 실행)
# 카운터에는 날짜 · 이벤트 이름 · 정해진 속성 값마다의 횟수만 있다(apps/api/src/events.ts).
set -euo pipefail

REPO=$(cd "$(dirname "$0")/.." && pwd -P)
. "$REPO/deploy/config.sh"
. "$REPO/deploy/lib.sh"

current=$(link_target current)
[ -n "$current" ] || die "릴리스가 없습니다 (deploy/release.sh)"
[ -x "$PTYPE_ROOT/bin/bun" ] || die "실행 파일이 없습니다: $PTYPE_ROOT/bin/bun (deploy/release.sh 가 둔다)"

cd "$PTYPE_ROOT/releases/$current"
BUN_RUNTIME_TRANSPILER_CACHE_PATH=0 exec "$PTYPE_ROOT/bin/bun" apps/api/scripts/events_report.ts --dir "$PTYPE_DATA_DIR" "$@"
