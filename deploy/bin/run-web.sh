#!/bin/sh
# 웹(Next.js)을 띄운다. launchd 가 서비스 계정으로 실행한다(local.ptype.web).
# 웹 프로세스는 운영 값 파일을 읽지 않는다 — 비밀 값이 필요 없다(공개 값은 빌드할 때 묶음에 들어갔다).
set -eu
umask 027

HERE=$(cd "$(dirname "$0")" && pwd -P)
RELEASE_DIR=$(cd "$HERE/../.." && pwd -P)
. "$RELEASE_DIR/deploy/config.sh"
exec >> "$PTYPE_LOG_DIR/web.log" 2>&1

export NODE_ENV=production
export NEXT_TELEMETRY_DISABLED=1
NEXT_DEPLOYMENT_ID=$(cat "$RELEASE_DIR/RELEASE_ID")
export NEXT_DEPLOYMENT_ID
export HOME="$PTYPE_RUN_DIR"
export TMPDIR="$PTYPE_RUN_DIR/tmp"
mkdir -p "$TMPDIR"

cd "$RELEASE_DIR/apps/web"
printf '%s\n%s\n' "$NEXT_DEPLOYMENT_ID" "$(cat "$PTYPE_CONTROL_DIR/restart" 2>/dev/null || true)" > "$PTYPE_RUN_DIR/web.started"
chmod 644 "$PTYPE_RUN_DIR/web.started" # 배포하는 계정이 읽는다
echo "$(date '+%Y-%m-%dT%H:%M:%S%z') 시작: 릴리스 $NEXT_DEPLOYMENT_ID"
exec "$PTYPE_ROOT/bin/node" node_modules/next/dist/bin/next start -H 127.0.0.1 -p "$PTYPE_WEB_PORT"
