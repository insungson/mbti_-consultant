#!/bin/sh
# API 서버를 띄운다. launchd 가 서비스 계정으로 실행한다(local.ptype.api).
# 운영 값 파일을 읽은 뒤 서버 프로세스로 바뀐다(exec) — launchd 가 서버를 바로 지켜본다.
set -eu
umask 027

HERE=$(cd "$(dirname "$0")" && pwd -P) # current 링크를 푼 실제 릴리스 폴더
RELEASE_DIR=$(cd "$HERE/../.." && pwd -P)
. "$RELEASE_DIR/deploy/config.sh"
exec >> "$PTYPE_LOG_DIR/api.log" 2>&1

if [ ! -r "$PTYPE_ENV_FILE" ]; then
  echo "운영 값 파일을 읽을 수 없습니다: $PTYPE_ENV_FILE"
  exit 78
fi
# 이름=값 줄만 읽는다. 값은 글자 그대로 쓴다(따옴표 · $ 를 풀지 않는다). 파일을 명령으로 실행하지 않는다.
while IFS= read -r line || [ -n "$line" ]; do
  case "$line" in '' | '#'*) continue ;; esac
  name=${line%%=*}
  case "$name" in
    '' | *[!A-Za-z0-9_]* | "$line")
      echo "운영 값 파일에 이름=값 모양이 아닌 줄이 있습니다 (내용은 찍지 않습니다)"
      exit 78
      ;;
  esac
  export "$name=${line#*=}"
done < "$PTYPE_ENV_FILE"

# 운영 모드 · 듣는 곳 · 카운터 위치는 운영 값 파일이 아니라 여기서 정한다.
# 운영 모드여야 비밀 값이 빠졌거나 시험용 키일 때 서버가 뜨지 않는다(파일에 그 줄이 빠져도 개발 모드로 뜨지 않게).
export NODE_ENV=production
export API_HOST=127.0.0.1
export API_PORT="$PTYPE_API_PORT"
export API_DATA_DIR="$PTYPE_DATA_DIR"
export HOME="$PTYPE_RUN_DIR"
export TMPDIR="$PTYPE_RUN_DIR/tmp"
export BUN_RUNTIME_TRANSPILER_CACHE_PATH=0 # 릴리스 폴더와 HOME 에 캐시를 쓰지 않는다
mkdir -p "$TMPDIR"

cd "$RELEASE_DIR"
# 어느 릴리스가 어느 요청으로 떴는지 남긴다(배포 스크립트가 이것을 보고 기다린다)
printf '%s\n%s\n' "$(cat RELEASE_ID)" "$(cat "$PTYPE_CONTROL_DIR/restart" 2>/dev/null || true)" > "$PTYPE_RUN_DIR/api.started"
chmod 644 "$PTYPE_RUN_DIR/api.started" # 배포하는 계정이 읽는다
echo "$(date '+%Y-%m-%dT%H:%M:%S%z') 시작: 릴리스 $(cat RELEASE_ID)"
exec "$PTYPE_ROOT/bin/bun" apps/api/src/server.ts
