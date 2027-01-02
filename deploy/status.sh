#!/bin/bash
# 상태 보기: deploy/status.sh   (아무것도 바꾸지 않는다)
set -uo pipefail

REPO=$(cd "$(dirname "$0")/.." && pwd -P)
. "$REPO/deploy/config.sh"
. "$REPO/deploy/lib.sh"

say "운영 폴더   $PTYPE_ROOT"
say "지금 릴리스 $(link_target current)"
say "이전 릴리스 $(link_target previous)"
say "릴리스 목록 $(ls -1 "$PTYPE_ROOT/releases" 2> /dev/null | sort -r | tr '\n' ' ')"
for name in $PTYPE_SERVICES restart logs; do
  if service_loaded "$name"; then
    state=$(launchctl print "$PTYPE_DOMAIN/$PTYPE_LABEL_PREFIX.$name" | awk -F' = ' '/^\t(state|pid|last exit code) =/ { gsub(/^\t/, "", $1); printf "%s=%s ", $1, $2 }')
    say "서비스 $name: $state"
  else
    say "서비스 $name: 등록되지 않음"
  fi
done
for name in $PTYPE_SERVICES; do
  say "뜬 릴리스 $name: $(head -1 "$PTYPE_RUN_DIR/$name.started" 2> /dev/null)  (뜬 시각 $(stat -f '%Sm' -t '%Y-%m-%d %H:%M:%S' "$PTYPE_RUN_DIR/$name.started" 2> /dev/null))"
done
code() { curl -s -m 5 -o /dev/null -w '%{http_code}' "$1" 2> /dev/null; }
say "웹 /               $(code "http://127.0.0.1:$PTYPE_WEB_PORT/")"
say "API /api/v1/health $(code "http://127.0.0.1:$PTYPE_API_PORT/api/v1/health")"
if service_loaded tunnel; then
  state=$(launchctl print "$PTYPE_DOMAIN/$PTYPE_LABEL_PREFIX.tunnel" | awk -F' = ' '/^\t(state|pid|last exit code) =/ { gsub(/^\t/, "", $1); printf "%s=%s ", $1, $2 }')
  say "서비스 tunnel: $state"
  say "Tunnel /ready      $(tunnel_ready_code)"
else
  say "서비스 tunnel: 등록되지 않음"
  say "Tunnel /ready      등록되지 않음"
fi
