#!/bin/bash
# 되돌리기: deploy/rollback.sh [릴리스]   (기본은 바로 전 릴리스)
# current 링크를 그 릴리스로 돌리고 서비스를 다시 띄운다. 다시 빌드하지 않는다.
set -euo pipefail

REPO=$(cd "$(dirname "$0")/.." && pwd -P)
. "$REPO/deploy/config.sh"
. "$REPO/deploy/lib.sh"
check_root_path

current=$(link_target current)
target=${1:-$(link_target previous)}
[ -n "$target" ] || die "되돌릴 릴리스가 없습니다 (previous 링크 없음). deploy/status.sh 에서 이름을 골라 적어 주세요"
valid_release "$target" || die "그런 릴리스가 없습니다: $target"
[ "$target" != "$current" ] || die "지금 도는 릴리스입니다: $target"
services_loaded || die "서비스가 등록되지 않았습니다 (sudo deploy/setup.sh services)"

take_lock
trap drop_lock EXIT

say "되돌리기: $current → $target"
point_link previous "$current"
point_link current "$target"
restart_and_wait "$target" || die "$target 이(가) ${PTYPE_RESTART_WAIT}초 안에 답하지 않았습니다. 로그: $PTYPE_LOG_DIR"
say "되돌리기 끝: $target"
