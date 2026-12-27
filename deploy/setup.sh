#!/bin/bash
# 한 번만 하는 준비와 서비스 등록. 운영에서는 관리자 권한으로 실행한다(사용자가 직접):
#
#   sudo deploy/setup.sh prepare    서비스 계정 · 운영 폴더 · 운영 값 파일의 틀을 만든다
#   sudo deploy/setup.sh services   launchd 서비스 넷을 등록하고 띄운다(첫 릴리스를 만든 뒤에)
#   sudo deploy/setup.sh stop       서비스를 내리고 등록을 지운다(폴더 · 계정 · 데이터는 그대로 둔다)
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
  [ "$(id -u)" -eq 0 ] || die "관리자 권한이 필요합니다: sudo deploy/setup.sh $command"
  OWNER=${SUDO_USER:-}
  [ -n "$OWNER" ] && [ "$OWNER" != root ] || die "sudo 로 실행한 계정을 알 수 없습니다 (root 로 바로 실행하지 마세요)"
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
}

case "$command" in
  prepare) prepare ;;
  services) services ;;
  stop) stop ;;
  *) die "쓰는 법: deploy/setup.sh prepare | services | stop" ;;
esac
