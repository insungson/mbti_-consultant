#!/bin/sh
# 하루 한 번 로그를 날짜별 파일로 옮기고 오래된 것을 지운다(local.ptype.logs).
# 서비스가 쓰던 파일은 그대로 두고 내용만 비운다 — 서비스를 다시 띄우지 않아도 된다.
# (옮기고 비우는 사이에 찍힌 줄은 빠질 수 있다. 이 로그에는 그래도 되는 것만 있다.)
set -eu
umask 027

HERE=$(cd "$(dirname "$0")" && pwd -P)
RELEASE_DIR=$(cd "$HERE/../.." && pwd -P)
. "$RELEASE_DIR/deploy/config.sh"

day=$(date +%Y%m%d)
for name in $PTYPE_SERVICES tunnel; do
  file="$PTYPE_LOG_DIR/$name.log"
  [ -s "$file" ] || continue
  cat "$file" >> "$file.$day"
  : > "$file"
done
# 정해 둔 모양의 파일만, 로그 폴더 바로 아래에서만 지운다
find "$PTYPE_LOG_DIR" -maxdepth 1 -type f \( -name 'api.log.*' -o -name 'web.log.*' -o -name 'tunnel.log.*' \) -mtime "+$PTYPE_LOG_DAYS" -delete
