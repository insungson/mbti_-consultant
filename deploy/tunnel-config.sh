#!/bin/bash
# Tunnel 설정 파일의 내용을 만든다: deploy/tunnel-config.sh <Tunnel 이름 또는 id> <사이트 주소 이름> [인증 파일 경로]
# 화면에 찍기만 한다(아무것도 바꾸지 않는다. 관리자 권한이 필요 없다). 포트는 deploy/config.sh 에서 읽는다.
# 경로 규칙: 같은 주소에서 /api/ 로 시작하면 API, 나머지는 웹, 그 밖의 주소는 404 (docs/plan/stage3_plan.md §3.2).
# 인증 파일을 안 주면 deploy/config.sh 의 Tunnel 폴더 안 정해진 이름을 쓴다. `setup.sh tunnel` 도 이 스크립트로 설정을 만든다(규칙은 여기 한 곳).
# 쓰는 법과 붙이는 순서는 deploy/README.md §16. 인증 파일과 만든 설정 파일은 저장소 밖에 둔다.
set -euo pipefail

REPO=$(cd "$(dirname "$0")/.." && pwd -P)
. "$REPO/deploy/config.sh"
. "$REPO/deploy/lib.sh"

[ $# -ge 2 ] && [ $# -le 3 ] || die "쓰는 법: deploy/tunnel-config.sh <Tunnel 이름 또는 id> <사이트 주소 이름> [인증 파일 경로]"
tunnel=$1
host=$(printf '%s' "$2" | tr '[:upper:]' '[:lower:]')
credentials=${3:-$PTYPE_TUNNEL_CREDENTIALS_FILE}

case "$tunnel" in
  '' | *[!A-Za-z0-9_-]*) die "Tunnel 이름은 영문 · 숫자 · - · _ 만 씁니다" ;;
esac
# 주소 이름만 받는다(https:// · 포트 · 경로 없이)
printf '%s' "$host" | grep -Eq '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' \
  || die "사이트 주소는 이름만 적습니다 (예: example.com)"
case "$credentials" in
  /*) ;;
  *) die "인증 파일 경로는 / 로 시작하는 전체 경로로 적습니다" ;;
esac
case "$credentials" in
  "$REPO"/*) die "인증 파일을 저장소 안에 두지 않습니다 (공개 저장소입니다)" ;;
esac

cat << YAML
# deploy/tunnel-config.sh 가 만든 내용이다. 포트를 바꿀 때는 deploy/config.sh 를 고치고 다시 만든다.
tunnel: $tunnel
credentials-file: $credentials

ingress:
  # path 는 정규식이고, 경로는 잘라 내지 않고 그대로 넘어간다. 위에서부터 처음 맞는 규칙을 쓴다.
  - hostname: $host
    path: ^/api/
    service: http://127.0.0.1:$PTYPE_API_PORT
  - hostname: $host
    service: http://127.0.0.1:$PTYPE_WEB_PORT
  # 그 밖의 주소로 온 요청
  - service: http_status:404
YAML
