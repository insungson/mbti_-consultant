#!/bin/bash
# 맥미니 설정 점검: deploy/host-check.sh   (아무것도 바꾸지 않는다. 관리자 권한이 필요 없다)
# 혼자 켜져서 혼자 도는 서버인지 본다: 정전 뒤 자동 켜짐 · 잠자기 · 디스크 잠금 · 자동 업데이트 · 디스크 여유 · 서비스.
# 고치는 방법은 deploy/README.md "맥미니 설정"에 있다. "확인"이 하나라도 있으면 1 로 끝난다.
set -uo pipefail

REPO=$(cd "$(dirname "$0")/.." && pwd -P)
. "$REPO/deploy/config.sh"
. "$REPO/deploy/lib.sh"

: "${PTYPE_MIN_FREE_GB:=20}"
problems=0
ok() { say "  좋음  $1"; }
note() { say "  알림  $1"; }
warn() {
  say "  확인  $1"
  problems=$((problems + 1))
}
power() { pmset -g 2> /dev/null | awk -v key="$1" '$1 == key { print $2; exit }'; }
update_pref() { defaults read /Library/Preferences/com.apple.SoftwareUpdate "$1" 2> /dev/null || true; }

say "전원"
case "$(power autorestart)" in
  1) ok "정전 뒤 전기가 돌아오면 저절로 켜진다" ;;
  *) warn "정전 뒤 저절로 켜지지 않는다 (autorestart)" ;;
esac
case "$(power sleep)" in
  0) ok "잠자기가 꺼져 있다" ;;
  "") warn "잠자기 설정을 읽지 못했다" ;;
  *) warn "$(power sleep)분 뒤 잠든다. 잠든 동안에는 사이트가 답하지 않는다 (sleep)" ;;
esac

say "디스크 잠금 (FileVault)"
case "$(fdesetup status 2> /dev/null)" in
  *"is Off"*) ok "꺼져 있다. 재부팅 뒤 아무도 로그인하지 않아도 서비스가 뜬다" ;;
  *"is On"*) warn "켜져 있다. 재부팅하면 누가 암호를 넣기 전까지 서비스가 뜨지 않는다" ;;
  *) warn "상태를 읽지 못했다 (fdesetup status)" ;;
esac

say "자동 업데이트"
if [ "$(update_pref AutomaticallyInstallMacOSUpdates)" = 1 ]; then
  note "macOS 업데이트를 저절로 설치한다. 밤사이 재시작될 수 있다(서비스는 부팅하면 다시 뜬다. 그동안 몇 분 끊긴다)"
else
  note "macOS 업데이트를 저절로 설치하지 않는다. 보안 업데이트를 직접 챙겨야 한다"
fi

say "디스크 여유"
free_gb=$(df -g "$PTYPE_ROOT" 2> /dev/null | awk 'NR == 2 { print $4 }')
[ -n "$free_gb" ] || free_gb=$(df -g / | awk 'NR == 2 { print $4 }')
if [ "$free_gb" -ge "$PTYPE_MIN_FREE_GB" ]; then
  ok "${free_gb}GB 남았다"
else
  warn "${free_gb}GB 남았다 (${PTYPE_MIN_FREE_GB}GB 아래). 릴리스 폴더 · 로그 · 다른 파일을 본다"
fi
if [ -d "$PTYPE_ROOT" ]; then
  # 서비스 계정만 읽는 폴더는 크기를 재지 못할 수 있다
  say "        운영 폴더: $(du -sh "$PTYPE_ROOT" 2> /dev/null | awk '{ print $1 }') · 로그: $(du -sh "$PTYPE_LOG_DIR" 2> /dev/null | awk '{ print $1 }')"
fi

say "서비스"
if [ ! -d "$PTYPE_ROOT" ]; then
  warn "운영 폴더가 없다: $PTYPE_ROOT (deploy/README.md §2 의 순서로 준비한다)"
else
  for name in $PTYPE_SERVICES restart logs; do
    if service_loaded "$name"; then ok "$name 등록됨"; else warn "$name 등록되지 않음 (sudo deploy/setup.sh services)"; fi
  done
  current=$(link_target current)
  if [ -n "$current" ] && healthy "$current"; then
    ok "웹과 API 가 지금 릴리스($current)로 답한다"
  else
    warn "웹 또는 API 가 답하지 않는다 (deploy/status.sh)"
  fi
  if service_loaded tunnel; then
    ready=$(tunnel_ready_code)
    if [ "$ready" = 200 ]; then
      ok "Tunnel 이 Cloudflare 에 붙어 있다 (/ready 200)"
    else
      warn "Tunnel 이 Cloudflare 에 붙어 있지 않다 (/ready $ready). deploy/status.sh, $PTYPE_LOG_DIR/tunnel.log"
    fi
  else
    note "Tunnel 은 등록되지 않았다 (밖에서는 닿지 않는다. sudo deploy/setup.sh tunnel — deploy/README.md §16)"
  fi
fi

say "밖에서 닿는 길"
listening() { netstat -an -p tcp 2> /dev/null | awk -v port="$1" '$NF == "LISTEN" { n = split($4, a, "."); if (a[n] == port) print $4 }'; }
for port in "$PTYPE_WEB_PORT" "$PTYPE_API_PORT"; do
  where=$(listening "$port" | tr '\n' ' ')
  case "$where" in
    "") ;; # 떠 있지 않다(위 "서비스"에서 알린다)
    "127.0.0.1.$port ") ok "포트 $port: 이 컴퓨터 안에서만 듣는다" ;;
    *) warn "포트 $port: 이 컴퓨터 밖에서도 닿는다 ($where)" ;;
  esac
done
if launchctl print system/com.openssh.sshd > /dev/null 2>&1; then
  note "원격 로그인(SSH)이 켜져 있다. 공유기에서 이 컴퓨터로 포트를 넘기지 않는다"
fi
if [ -n "$(listening 5900)" ]; then
  note "화면 공유가 켜져 있다(같은 집 네트워크에서 닿는다). 공유기에서 이 컴퓨터로 포트를 넘기지 않는다"
fi

say ""
if [ "$problems" -eq 0 ]; then say "확인할 것이 없습니다."; else say "확인할 것 ${problems}가지."; fi
[ "$problems" -eq 0 ]
