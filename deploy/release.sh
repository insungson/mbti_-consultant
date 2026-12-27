#!/bin/bash
# 배포: deploy/release.sh [커밋]   (기본은 main)
# 정한 커밋을 새 릴리스 폴더에 꺼내 설치 · 검사 · 빌드 · 시운전한 뒤, current 링크를 바꾸고 서비스를 다시 띄운다.
# 새 릴리스가 답하지 않으면 이전 릴리스로 되돌린다. 관리자 권한 없이 배포하는 계정으로 실행한다.
set -euo pipefail

REPO=$(cd "$(dirname "$0")/.." && pwd -P)
. "$REPO/deploy/config.sh"
. "$REPO/deploy/lib.sh"
check_root_path

ref=${1:-main}
[ -d "$PTYPE_ROOT/releases" ] && [ -d "$PTYPE_CONTROL_DIR" ] || die "운영 폴더가 없습니다. 먼저 deploy/setup.sh prepare 를 실행하세요 (deploy/README.md)"
sha=$(git -C "$REPO" rev-parse --verify --quiet "$ref^{commit}") || die "커밋을 찾지 못했습니다: $ref"
id="$(date +%Y%m%d-%H%M%S)-${sha:0:7}"
dir="$PTYPE_ROOT/releases/$id"

smoke_tmp=""
smoke_pids=""
switched=false
cleanup() {
  local pid
  for pid in $smoke_pids; do kill "$pid" 2> /dev/null || true; done
  # 시운전용 임시 폴더(mktemp 로 만든 것)만 지운다
  case "$smoke_tmp" in "$PTYPE_CONTROL_DIR"/smoke.*) rm -rf "${smoke_tmp:?}" ;; esac
  # 링크를 바꾸기 전에 멈췄으면 만들다 만 릴리스를 치운다
  if ! $switched && [ -d "$dir" ]; then remove_release "$id"; fi
  drop_lock
}
take_lock
trap cleanup EXIT

ensure_tool bun "$PTYPE_BUN_VERSION"
ensure_tool node "$PTYPE_NODE_VERSION"
# 여기서부터는 정해 둔 실행 파일만 쓴다
export PATH="$PTYPE_ROOT/bin:/usr/bin:/bin:/usr/sbin:/sbin"

say "릴리스 $id  (커밋 $sha)"
mkdir "$dir"
git -C "$REPO" archive "$sha" | tar -x -C "$dir"
printf '%s\n' "$id" > "$dir/RELEASE_ID"
printf '%s\n' "$sha" > "$dir/RELEASE_COMMIT"
cd "$dir"

say "1/5 설치"
bun install --frozen-lockfile > "$dir/install.log" 2>&1 || {
  tail -20 "$dir/install.log" >&2
  die "설치 실패"
}

say "2/5 검사 (bun run check)"
bun run check > "$dir/check.log" 2>&1 || {
  tail -40 "$dir/check.log" >&2
  die "검사 실패 — 배포하지 않았습니다"
}

say "3/5 빌드"
(
  load_env_file "$PTYPE_BUILD_ENV_FILE"
  [ -n "${NEXT_PUBLIC_TURNSTILE_SITE_KEY:-}" ] || say "  알림: 사이트 키가 없어 시험용 키로 빌드합니다. 운영 API 는 그 토큰을 받지 않습니다 ($PTYPE_BUILD_ENV_FILE)"
  [ -n "${SITE_URL:-}" ] || say "  알림: 대표 주소(SITE_URL)가 없어 자리 주소로 빌드합니다. 공유 미리보기 그림의 주소가 맞지 않습니다"
  if [ "${SITE_INDEXING:-}" = on ]; then say "  검색 허용(SITE_INDEXING=on)으로 빌드합니다"; else say "  검색에서 뺀 채로 빌드합니다(일반 공개 전)"; fi
  NEXT_DEPLOYMENT_ID="$id" NEXT_TELEMETRY_DISABLED=1 bun run build > "$dir/build.log" 2>&1
) || {
  tail -40 "$dir/build.log" >&2
  die "빌드 실패 — 배포하지 않았습니다"
}

say "4/5 시운전 (포트 $PTYPE_SMOKE_WEB_PORT · $PTYPE_SMOKE_API_PORT)"
for port in "$PTYPE_SMOKE_WEB_PORT" "$PTYPE_SMOKE_API_PORT"; do
  ! nc -z 127.0.0.1 "$port" 2> /dev/null || die "시운전 포트 $port 를 다른 프로그램이 쓰고 있습니다"
done
smoke_tmp=$(mktemp -d "$PTYPE_CONTROL_DIR/smoke.XXXXXX")
(
  cd "$dir/apps/web"
  NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 NEXT_DEPLOYMENT_ID="$id" \
    exec node node_modules/next/dist/bin/next start -H 127.0.0.1 -p "$PTYPE_SMOKE_WEB_PORT"
) > "$smoke_tmp/web.log" 2>&1 &
smoke_pids="$!"
(
  # 개발 모드 + 자리만 채운 값으로 띄운다. 모델을 부르지 않고 "뜨는지"만 본다. 운영 값은 읽지 않는다.
  for name in $(cd apps/api && bun -e 'import { listRequiredEnv } from "@repo/core/chatbot"; console.log((await listRequiredEnv()).join(" "));'); do
    export "$name=smoke"
  done
  unset NODE_ENV SESSION_SECRET TURNSTILE_SECRET_KEY TURNSTILE_HOSTNAMES API_CLIENT_IP_HEADER
  API_HOST=127.0.0.1 API_PORT="$PTYPE_SMOKE_API_PORT" API_DATA_DIR="$smoke_tmp/data" BUN_RUNTIME_TRANSPILER_CACHE_PATH=0 \
    exec bun apps/api/src/server.ts
) > "$smoke_tmp/api.log" 2>&1 &
smoke_pids="$smoke_pids $!"

smoke_get() { curl -fsS -m 5 "http://127.0.0.1:$1$2" 2> /dev/null; }
ok=false
for _ in $(seq 1 30); do
  if smoke_get "$PTYPE_SMOKE_WEB_PORT" / | grep -q "data-dpl-id=\"$id\"" \
    && smoke_get "$PTYPE_SMOKE_WEB_PORT" /types/INFP > /dev/null \
    && smoke_get "$PTYPE_SMOKE_WEB_PORT" /chat/career > /dev/null \
    && smoke_get "$PTYPE_SMOKE_API_PORT" /api/v1/health > /dev/null; then
    ok=true
    break
  fi
  sleep 1
done
for pid in $smoke_pids; do kill "$pid" 2> /dev/null || true; done
wait 2> /dev/null || true
smoke_pids=""
if ! $ok; then
  tail -15 "$smoke_tmp/web.log" "$smoke_tmp/api.log" >&2 || true
  die "시운전 실패 — 배포하지 않았습니다"
fi

say "5/5 바꾸기"
before=$(link_target current)
before_previous=$(link_target previous)
[ -z "$before" ] || point_link previous "$before"
point_link current "$id"
switched=true

if ! services_loaded; then
  say "릴리스를 준비했습니다: $id"
  say "서비스가 아직 등록되지 않았습니다. 관리자 권한으로 등록하면 이 릴리스로 뜹니다:  sudo deploy/setup.sh services"
  exit 0
fi

if restart_and_wait "$id"; then
  prune_releases
  say "배포 끝: $id"
  exit 0
fi

say "새 릴리스가 ${PTYPE_RESTART_WAIT}초 안에 답하지 않았습니다. 로그: $PTYPE_LOG_DIR"
if [ -n "$before" ] && valid_release "$before"; then
  point_link current "$before"
  # previous 링크도 배포 전으로 돌려놓는다
  if [ -n "$before_previous" ]; then point_link previous "$before_previous"; else rm -f "${PTYPE_ROOT:?}/previous"; fi
  if restart_and_wait "$before"; then
    die "이전 릴리스로 되돌렸습니다: $before (실패한 릴리스 $id 는 남겨 두었습니다)"
  fi
  die "이전 릴리스($before)로 되돌렸지만 그것도 답하지 않습니다. deploy/status.sh 로 상태를 보세요"
fi
die "되돌릴 이전 릴리스가 없습니다. deploy/status.sh 로 상태를 보세요"
