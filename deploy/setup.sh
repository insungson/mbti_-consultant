#!/bin/bash
# 한 번만 하는 준비와 서비스 등록. 운영에서는 관리자 권한으로 실행한다(사용자가 직접):
#
#   sudo deploy/setup.sh prepare    서비스 계정 · 운영 폴더 · 운영 값 파일의 틀을 만든다
#   sudo deploy/setup.sh services   launchd 서비스 넷을 등록하고 띄운다(첫 릴리스를 만든 뒤에)
#   sudo deploy/setup.sh stop       서비스를 내리고 등록을 지운다(폴더 · 계정 · 데이터는 그대로 둔다. Tunnel 은 건드리지 않는다)
#   sudo deploy/setup.sh tunnel <Tunnel 이름 또는 id> <사이트 주소 이름> [인증 파일 경로]
#                                   cloudflared 를 복사하고 설정 · 인증 파일을 두고 local.ptype.tunnel 을 등록한다(DNS 는 건드리지 않는다)
#   sudo deploy/setup.sh tunnel-stop  Tunnel 서비스만 내리고 등록을 지운다(설정 · 인증 파일 · 로그는 남긴다)
#        deploy/setup.sh tunnel-plist 등록할 Tunnel 서비스 정의를 찍기만 한다(관리자 권한 없이)
#
# 여러 번 실행해도 된다(이미 있는 것은 그대로 둔다). 순서와 설명은 deploy/README.md.
set -euo pipefail

REPO=$(cd "$(dirname "$0")/.." && pwd -P)
. "$REPO/deploy/config.sh"
. "$REPO/deploy/lib.sh"
check_root_path

command=${1:-}
LABELS="api web restart logs"

if [ "$PTYPE_DOMAIN" = system ]; then
  system=true
  OWNER=${SUDO_USER:-}
  # tunnel-plist 는 찍기만 한다(아무것도 바꾸지 않는다)
  if [ "$command" != tunnel-plist ]; then
    [ "$(id -u)" -eq 0 ] || die "관리자 권한이 필요합니다: sudo deploy/setup.sh $command"
    [ -n "$OWNER" ] && [ "$OWNER" != root ] || die "sudo 로 실행한 계정을 알 수 없습니다 (root 로 바로 실행하지 마세요)"
  fi
  PLIST_DIR=/Library/LaunchDaemons
else
  # 연습: 내 계정의 launchd 영역에서, 관리자 권한 없이 (deploy/README.md "연습")
  system=false
  [ "$(id -u)" -ne 0 ] || die "연습은 관리자 권한 없이 실행합니다"
  [ "$PTYPE_ROOT" != /opt/ptype ] || die "연습에는 PTYPE_ROOT 를 다른 폴더로 정해야 합니다"
  OWNER=$(id -un)
  PLIST_DIR="$PTYPE_ROOT/launchd"
fi

# own <주인> <그룹> <권한> <경로> — 운영에서만 주인을 바꾼다
own() {
  if $system; then chown "$1:$2" "$4"; fi
  chmod "$3" "$4"
}

make_account() {
  local id free=""
  if dscl . -read "/Users/$PTYPE_USER" > /dev/null 2>&1; then
    say "서비스 계정이 이미 있습니다: $PTYPE_USER"
    return 0
  fi
  [[ "$PTYPE_USER" =~ ^_[a-z][a-z0-9]*$ ]] || die "서비스 계정 이름은 _ 로 시작하는 영문 소문자여야 합니다"
  # 사용자 · 그룹 번호가 둘 다 비어 있는 것을 고른다(300번대는 시스템 계정 자리)
  for id in $(seq 350 399); do
    if dscl . -list /Users UniqueID | awk '{ print $2 }' | grep -qx "$id"; then continue; fi
    if dscl . -list /Groups PrimaryGroupID | awk '{ print $2 }' | grep -qx "$id"; then continue; fi
    free=$id
    break
  done
  [ -n "$free" ] || die "비어 있는 계정 번호를 찾지 못했습니다 (350 ~ 399)"
  id=$free
  dscl . -create "/Groups/$PTYPE_USER"
  dscl . -create "/Groups/$PTYPE_USER" PrimaryGroupID "$id"
  dscl . -create "/Groups/$PTYPE_USER" RealName "ptype service"
  dscl . -create "/Groups/$PTYPE_USER" Password '*'
  dscl . -create "/Users/$PTYPE_USER"
  dscl . -create "/Users/$PTYPE_USER" UniqueID "$id"
  dscl . -create "/Users/$PTYPE_USER" PrimaryGroupID "$id"
  dscl . -create "/Users/$PTYPE_USER" RealName "ptype service"
  dscl . -create "/Users/$PTYPE_USER" UserShell /usr/bin/false # 로그인하지 못한다
  dscl . -create "/Users/$PTYPE_USER" NFSHomeDirectory /var/empty
  dscl . -create "/Users/$PTYPE_USER" Password '*'             # 암호로 들어올 수 없다
  dscl . -create "/Users/$PTYPE_USER" IsHidden 1               # 로그인 화면에 보이지 않는다
  say "서비스 계정을 만들었습니다: $PTYPE_USER (번호 $id)"
}

prepare() {
  local group=staff file
  if $system; then make_account; fi

  mkdir -p "$PTYPE_ROOT/releases" "$PTYPE_ROOT/bin" "$PTYPE_ROOT/env" "$PTYPE_CONTROL_DIR" \
    "$PTYPE_DATA_DIR" "$PTYPE_LOG_DIR" "$PTYPE_RUN_DIR"

  # 배포하는 계정이 쓰는 곳: 릴리스 · 실행 파일 · 요청 표시. 서비스 계정은 읽기만 한다.
  for file in "$PTYPE_ROOT" "$PTYPE_ROOT/releases" "$PTYPE_ROOT/bin" "$PTYPE_CONTROL_DIR"; do
    own "$OWNER" "$group" 755 "$file"
  done
  # 서비스 계정이 쓰는 곳: 카운터 · 로그(관리자 그룹이 읽는다) · 실행 중 파일
  # 카운터 폴더는 관리자 그룹이 들어갈 수 있게 한다. 그 안의 사용 한도 카운터(usage.sqlite)는 서비스 계정만 읽고(600, 서버가 정한다),
  # 분석 이벤트 카운터(events.sqlite)는 숫자뿐이라 관리자 그룹이 읽는다(640, deploy/events.sh)
  own "$PTYPE_USER" admin 750 "$PTYPE_DATA_DIR"
  if [ -e "$PTYPE_DATA_DIR/events.sqlite" ]; then own "$PTYPE_USER" admin 640 "$PTYPE_DATA_DIR/events.sqlite"; fi
  own "$PTYPE_USER" admin 750 "$PTYPE_LOG_DIR"
  own "$PTYPE_USER" "$PTYPE_USER" 755 "$PTYPE_RUN_DIR"
  for file in api.log web.log; do
    touch "$PTYPE_LOG_DIR/$file"
    own "$PTYPE_USER" admin 640 "$PTYPE_LOG_DIR/$file"
  done

  # 운영 값 파일: 관리자만 고치고 서비스 계정만 읽는다. 이미 있으면 건드리지 않는다.
  own root wheel 755 "$PTYPE_ROOT/env"
  if [ ! -e "$PTYPE_ENV_FILE" ]; then
    cp "$REPO/deploy/production.env.example" "$PTYPE_ENV_FILE"
    say "운영 값 파일의 틀을 두었습니다(값은 비어 있습니다): $PTYPE_ENV_FILE"
  fi
  own root "$PTYPE_USER" 640 "$PTYPE_ENV_FILE"
  if [ ! -e "$PTYPE_BUILD_ENV_FILE" ]; then
    cp "$REPO/deploy/build.env.example" "$PTYPE_BUILD_ENV_FILE"
  fi
  own "$OWNER" "$group" 644 "$PTYPE_BUILD_ENV_FILE"

  say "준비 끝: $PTYPE_ROOT"
  say "다음: ① $PTYPE_ENV_FILE 에 값을 채운다  ② deploy/release.sh  ③ sudo deploy/setup.sh services"
}

plist_open() {
  cat << EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$PTYPE_LABEL_PREFIX.$1</string>
EOF
}

plist_close() { printf '</dict>\n</plist>\n'; }

# 서비스 계정으로 돌리는 것(운영에서만 적는다. 연습에서는 내 계정으로 돈다)
plist_user() {
  if ! $system; then return 0; fi
  cat << EOF
  <key>UserName</key>
  <string>$PTYPE_USER</string>
  <key>GroupName</key>
  <string>$PTYPE_USER</string>
EOF
}

plist_env() {
  [ -n "${PTYPE_CONFIG_LOCAL:-}" ] || return 0
  cat << EOF
  <key>EnvironmentVariables</key>
  <dict>
    <key>PTYPE_CONFIG_LOCAL</key>
    <string>$PTYPE_CONFIG_LOCAL</string>
  </dict>
EOF
}

# 웹 · API: 부팅할 때 뜨고, 죽으면 다시 뜬다. 멈출 때는 SIGTERM 뒤 30초를 기다린다(받던 답변을 마저 보낸다).
plist_server() {
  plist_open "$1"
  plist_user
  plist_env
  cat << EOF
  <key>ProgramArguments</key>
  <array>
    <string>$PTYPE_ROOT/current/deploy/bin/run-$1.sh</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>ExitTimeOut</key>
  <integer>30</integer>
  <key>SoftResourceLimits</key>
  <dict>
    <key>NumberOfFiles</key>
    <integer>4096</integer>
  </dict>
  <key>StandardOutPath</key>
  <string>$PTYPE_LOG_DIR/$1.log</string>
  <key>StandardErrorPath</key>
  <string>$PTYPE_LOG_DIR/$1.log</string>
EOF
  plist_close
}

# 다시 띄우기: 배포하는 계정이 요청 파일에 표시를 적으면, 아직 그 표시로 뜨지 않은 서비스에 SIGTERM 을 보낸다.
# 관리자 권한으로 도는 것은 아래 한 줄뿐이다. 저장소나 릴리스 폴더의 파일을 실행하지 않는다.
plist_restart() {
  plist_open restart
  cat << EOF
  <key>ProgramArguments</key>
  <array>
    <string>/bin/sh</string>
    <string>-c</string>
    <string>n=\$(/bin/cat "\$1" 2&gt;/dev/null); [ -n "\$n" ] || exit 0; for s in $PTYPE_SERVICES; do /usr/bin/grep -qxF -- "\$n" "\$2/\$s.started" 2&gt;/dev/null || /bin/launchctl kill SIGTERM "\$3.\$s"; done; exit 0</string>
    <string>sh</string>
    <string>$PTYPE_CONTROL_DIR/restart</string>
    <string>$PTYPE_RUN_DIR</string>
    <string>$PTYPE_DOMAIN/$PTYPE_LABEL_PREFIX</string>
  </array>
  <key>WatchPaths</key>
  <array>
    <string>$PTYPE_CONTROL_DIR/restart</string>
  </array>
EOF
  plist_close
}

# 로그 정리: 날마다 04:10
plist_logs() {
  plist_open logs
  plist_user
  plist_env
  cat << EOF
  <key>ProgramArguments</key>
  <array>
    <string>$PTYPE_ROOT/current/deploy/bin/rotate-logs.sh</string>
  </array>
  <key>StartCalendarInterval</key>
  <dict>
    <key>Hour</key>
    <integer>4</integer>
    <key>Minute</key>
    <integer>10</integer>
  </dict>
EOF
  plist_close
}

unload() {
  local target="$PTYPE_DOMAIN/$PTYPE_LABEL_PREFIX.$1" waited=0
  launchctl print "$target" > /dev/null 2>&1 || return 0
  launchctl bootout "$target" 2> /dev/null || true
  # 서비스가 다 내려갈 때까지 기다린다(받던 답변을 마저 보내느라 30초까지 걸린다)
  while launchctl print "$target" > /dev/null 2>&1; do
    [ "$waited" -lt 45 ] || die "서비스가 내려가지 않습니다: $1"
    sleep 1
    waited=$((waited + 1))
  done
}

services() {
  local name file
  [ -x "$PTYPE_ROOT/current/deploy/bin/run-web.sh" ] || die "릴리스가 없습니다. 먼저 deploy/release.sh 를 실행하세요"
  [ -x "$PTYPE_ROOT/bin/bun" ] && [ -x "$PTYPE_ROOT/bin/node" ] || die "실행 파일이 없습니다. 먼저 deploy/release.sh 를 실행하세요"
  [ -e "$PTYPE_CONTROL_DIR/restart" ] || {
    : > "$PTYPE_CONTROL_DIR/restart"
    own "$OWNER" staff 644 "$PTYPE_CONTROL_DIR/restart"
  }
  mkdir -p "$PLIST_DIR"
  for name in $LABELS; do
    file="$PLIST_DIR/$PTYPE_LABEL_PREFIX.$name.plist"
    unload "$name"
    case "$name" in
      restart) plist_restart ;;
      logs) plist_logs ;;
      *) plist_server "$name" ;;
    esac > "$file"
    plutil -lint -s "$file" || die "서비스 정의가 올바르지 않습니다: $file"
    own root wheel 644 "$file"
    launchctl bootstrap "$PTYPE_DOMAIN" "$file"
  done
  say "서비스를 등록했습니다($PTYPE_DOMAIN): $LABELS"
  say "확인: deploy/status.sh"
}

stop() {
  local name file
  for name in $LABELS; do
    unload "$name"
    file="${PLIST_DIR:?}/${PTYPE_LABEL_PREFIX:?}.$name.plist"
    rm -f "$file"
  done
  say "서비스를 내리고 등록을 지웠습니다. 폴더($PTYPE_ROOT) · 계정 · 데이터는 그대로입니다"
  if service_loaded tunnel; then
    say "Tunnel 은 그대로 떠 있습니다(밖에서는 오류 화면이 보입니다). 내리려면: deploy/setup.sh tunnel-stop"
  fi
}

# ── Tunnel (cloudflared) ──────────────────────────────────────────────────

check_tunnel_values() {
  [[ "$PTYPE_TUNNEL_METRICS_PORT" =~ ^[0-9]{1,5}$ ]] && [ "$((10#$PTYPE_TUNNEL_METRICS_PORT))" -ge 1 ] && [ "$((10#$PTYPE_TUNNEL_METRICS_PORT))" -le 65535 ] \
    || die "PTYPE_TUNNEL_METRICS_PORT 는 1 ~ 65535 의 숫자여야 합니다"
  [[ "$PTYPE_TUNNEL_DIR" =~ ^/[A-Za-z0-9._/-]+$ && "$PTYPE_TUNNEL_CONFIG_FILE" =~ ^/[A-Za-z0-9._/-]+$ && "$PTYPE_TUNNEL_CREDENTIALS_FILE" =~ ^/[A-Za-z0-9._/-]+$ ]] \
    || die "Tunnel 폴더 · 설정 파일 · 인증 파일 경로는 단순한 글자만 씁니다 (deploy/config.sh)"
}

# as_owner <명령…> — cloudflared 를 실행하는 것과 $PTYPE_ROOT/bin 에 쓰는 것은 관리자 권한(root)이 아니라
# 배포하는 계정으로 한다(bun · node 복사와 같다. 그 계정이 쓸 수 있는 파일을 root 로 실행하거나 root 로 덮어쓰지 않는다).
# 연습(관리자 권한 없음)에서는 그냥 실행한다.
as_owner() {
  if $system; then
    sudo -u "$OWNER" "$@"
  else
    "$@"
  fi
}

# cloudflared 실행 파일의 자리. sudo 의 PATH 에는 Homebrew 폴더가 없을 수 있어 그 폴더들도 본다.
# PTYPE_CLOUDFLARED 로 다른 실행 파일을 정해 줄 수 있다(연습 · 시험용).
find_cloudflared() {
  local src
  if [ -n "${PTYPE_CLOUDFLARED:-}" ]; then
    src=$PTYPE_CLOUDFLARED
  else
    src=$(PATH="$PATH:/opt/homebrew/bin:/usr/local/bin" command -v cloudflared || true)
  fi
  [ -n "$src" ] && [ -f "$src" ] && [ -x "$src" ] || die "cloudflared 를 찾지 못했습니다. 설치한 뒤(brew install cloudflared) 다시 실행하세요. 다른 자리에 있으면: sudo PTYPE_CLOUDFLARED=<경로> deploy/setup.sh tunnel <이름> <주소> [인증 파일] (sudo 는 환경변수를 넘기지 않으므로 sudo 바로 뒤에 적는다)"
  as_owner "$src" --version > /dev/null 2>&1 || die "cloudflared 를 실행하지 못했습니다: $src"
  printf '%s\n' "$src"
}

plist_tunnel() {
  plist_open tunnel
  plist_user
  cat << EOF
  <key>ProgramArguments</key>
  <array>
    <string>$PTYPE_ROOT/bin/cloudflared</string>
    <string>tunnel</string>
    <string>--config</string>
    <string>$PTYPE_TUNNEL_CONFIG_FILE</string>
    <string>--no-autoupdate</string>
    <string>--metrics</string>
    <string>127.0.0.1:$PTYPE_TUNNEL_METRICS_PORT</string>
    <string>run</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>HOME</key>
    <string>$PTYPE_RUN_DIR</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>ExitTimeOut</key>
  <integer>40</integer>
  <key>StandardOutPath</key>
  <string>$PTYPE_LOG_DIR/tunnel.log</string>
  <key>StandardErrorPath</key>
  <string>$PTYPE_LOG_DIR/tunnel.log</string>
EOF
  plist_close
}

# tunnel <Tunnel 이름 또는 id> <사이트 주소 이름> [인증 파일 경로]
# 검사(입력 · 설정 문법)를 모두 마친 뒤에만 파일을 바꾼다.
tunnel() {
  local name host host_lc source="" scratch cloudflared srcdir file plist
  [ $# -ge 2 ] && [ $# -le 3 ] || die "쓰는 법: deploy/setup.sh tunnel <Tunnel 이름 또는 id> <사이트 주소 이름> [인증 파일 경로]"
  name=$1
  host=$2
  host_lc=$(printf '%s' "$host" | tr '[:upper:]' '[:lower:]')
  plist="$PLIST_DIR/$PTYPE_LABEL_PREFIX.tunnel.plist"
  check_tunnel_values
  if [ $# -eq 3 ]; then
    source=$3
    case "$source" in
      /*) ;;
      *) die "인증 파일 경로는 / 로 시작하는 전체 경로로 적습니다" ;;
    esac
    [ ! -L "$source" ] || die "인증 파일이 심볼릭 링크입니다. 링크가 아니라 파일 자체의 경로를 적습니다"
    srcdir=$(cd "$(dirname "$source")" 2> /dev/null && pwd -P) || die "인증 파일이 없습니다: $source"
    case "$srcdir/" in
      "$REPO"/*) die "인증 파일을 저장소 안에 두지 않습니다 (공개 저장소입니다)" ;;
    esac
    [ -f "$source" ] || die "인증 파일이 파일이 아니거나 없습니다: $source"
    [ -s "$source" ] || die "인증 파일이 비어 있습니다: $source"
  else
    [ -f "$PTYPE_TUNNEL_CREDENTIALS_FILE" ] && [ -s "$PTYPE_TUNNEL_CREDENTIALS_FILE" ] \
      || die "인증 파일이 없습니다. 경로를 함께 적어 다시 실행하세요: deploy/setup.sh tunnel $name $host <인증 파일 경로>"
  fi

  scratch=$(mktemp -d "${TMPDIR:-/tmp}/ptype-tunnel.XXXXXX")
  # 어디서 멈추든 임시 폴더와 서비스 정의 임시 파일($plist.new)을 남기지 않는다
  trap "rm -rf '$scratch' '$plist.new'" EXIT
  # 배포하는 계정(cloudflared 를 실행한다)이 임시 설정을 읽을 수 있게 한다. 설정에는 비밀이 없다
  chmod 755 "$scratch"
  # 설정 내용의 규칙은 deploy/tunnel-config.sh 한 곳에 있다(입력 검사 포함)
  "$REPO/deploy/tunnel-config.sh" "$name" "$host" "$PTYPE_TUNNEL_CREDENTIALS_FILE" > "$scratch/config.yml" || exit 1
  chmod 644 "$scratch/config.yml"
  cloudflared=$(find_cloudflared)
  as_owner "$cloudflared" tunnel --config "$scratch/config.yml" ingress validate > "$scratch/validate.out" 2>&1 || {
    cat "$scratch/validate.out" >&2
    die "cloudflared 가 설정을 받아들이지 않습니다. 아무것도 바꾸지 않았습니다"
  }
  [ -d "$PTYPE_ROOT/bin" ] && [ -d "$PTYPE_LOG_DIR" ] && [ -d "$PTYPE_RUN_DIR" ] || die "운영 폴더가 준비되지 않았습니다. 먼저 deploy/setup.sh prepare 를 실행하세요"

  mkdir -p "$PTYPE_TUNNEL_DIR"
  own root "$PTYPE_USER" 750 "$PTYPE_TUNNEL_DIR"

  as_owner rm -f "$PTYPE_ROOT/bin/cloudflared.new"
  as_owner cp "$cloudflared" "$PTYPE_ROOT/bin/cloudflared.new"
  as_owner chmod 755 "$PTYPE_ROOT/bin/cloudflared.new"
  as_owner mv -f "$PTYPE_ROOT/bin/cloudflared.new" "$PTYPE_ROOT/bin/cloudflared"
  say "실행 파일을 복사했습니다: cloudflared $(as_owner "$PTYPE_ROOT/bin/cloudflared" --version 2> /dev/null | head -1)"

  if [ -n "$source" ] && ! [ "$source" -ef "$PTYPE_TUNNEL_CREDENTIALS_FILE" ]; then
    file="$PTYPE_TUNNEL_CREDENTIALS_FILE.new"
    (umask 077 && cp "$source" "$file")
    own root "$PTYPE_USER" 640 "$file"
    mv -f "$file" "$PTYPE_TUNNEL_CREDENTIALS_FILE"
    say "인증 파일을 두었습니다: $PTYPE_TUNNEL_CREDENTIALS_FILE"
  fi
  own root "$PTYPE_USER" 640 "$PTYPE_TUNNEL_CREDENTIALS_FILE"

  file="$PTYPE_TUNNEL_CONFIG_FILE.new"
  cp "$scratch/config.yml" "$file"
  own root "$PTYPE_USER" 640 "$file"
  mv -f "$file" "$PTYPE_TUNNEL_CONFIG_FILE"
  say "설정 파일을 두었습니다: $PTYPE_TUNNEL_CONFIG_FILE"

  touch "$PTYPE_LOG_DIR/tunnel.log"
  own "$PTYPE_USER" admin 640 "$PTYPE_LOG_DIR/tunnel.log"

  mkdir -p "$PLIST_DIR"
  plist_tunnel > "$plist.new"
  plutil -lint -s "$plist.new" || die "서비스 정의가 올바르지 않습니다: $plist"
  unload tunnel
  mv -f "$plist.new" "$plist"
  own root wheel 644 "$plist"
  launchctl bootstrap "$PTYPE_DOMAIN" "$plist" || die "Tunnel 서비스를 올리지 못했습니다. 지금 Tunnel 이 내려가 있습니다(밖에서는 오류 화면이 보입니다). 원인을 고친 뒤 같은 명령을 다시 실행하세요"
  say "Tunnel 서비스를 등록했습니다($PTYPE_DOMAIN): $PTYPE_LABEL_PREFIX.tunnel"
  say "이 스크립트는 주소(DNS)를 건드리지 않았습니다. 다음 순서:"
  say "  ① 밖에서 오는 요청에 접근 제한을 먼저 건다(deploy/README.md §16)"
  say "  ② 그다음 주소를 연결한다: cloudflared tunnel route dns $name $host_lc"
  say "확인: deploy/status.sh (Tunnel /ready 가 200 이면 Cloudflare 에 붙은 것)"
}

tunnel_stop() {
  unload tunnel
  rm -f "${PLIST_DIR:?}/${PTYPE_LABEL_PREFIX:?}.tunnel.plist"
  say "Tunnel 서비스를 내리고 등록을 지웠습니다. 설정 · 인증 파일 · 로그는 그대로입니다 ($PTYPE_TUNNEL_DIR)"
  say "밖에서 오는 길이 닫혔습니다. 다시 열려면: deploy/setup.sh tunnel <이름> <주소>"
}

case "$command" in
  prepare) prepare ;;
  services) services ;;
  stop) stop ;;
  tunnel)
    shift
    tunnel "$@"
    ;;
  tunnel-stop) tunnel_stop ;;
  tunnel-plist)
    check_tunnel_values
    plist_tunnel
    ;;
  *) die "쓰는 법: deploy/setup.sh prepare | services | stop | tunnel <이름> <주소> [인증 파일] | tunnel-stop" ;;
esac
