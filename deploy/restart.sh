#!/bin/bash
# 다시 띄우기: deploy/restart.sh   (릴리스는 그대로. 운영 값 파일을 고친 뒤에 쓴다)
set -euo pipefail

REPO=$(cd "$(dirname "$0")/.." && pwd -P)
. "$REPO/deploy/config.sh"
. "$REPO/deploy/lib.sh"
check_root_path

current=$(link_target current)
[ -n "$current" ] || die "릴리스가 없습니다 (deploy/release.sh)"
services_loaded || die "서비스가 등록되지 않았습니다 (sudo deploy/setup.sh services)"

take_lock
trap drop_lock EXIT

restart_and_wait "$current" || die "${PTYPE_RESTART_WAIT}초 안에 답하지 않았습니다. 로그: $PTYPE_LOG_DIR"
say "다시 띄웠습니다: $current"
