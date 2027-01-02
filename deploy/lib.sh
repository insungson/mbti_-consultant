# 배포 · 되돌리기 · 준비 스크립트가 같이 쓰는 함수 (bash 3.2). config.sh 를 먼저 읽는다.

RELEASE_NAME='^[0-9]{8}-[0-9]{6}-[0-9a-f]{7}$'

say() { printf '%s\n' "$*"; }
die() {
  printf '멈춤: %s\n' "$*" >&2
  exit 1
}

# 폴더 이름이 plist(XML)와 명령에 그대로 들어간다. 단순한 글자만 받고, 얕은 폴더(/ · /opt 등)는 받지 않는다.
check_root_path() {
  [[ "$PTYPE_ROOT" =~ ^/[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)+$ ]] || die "PTYPE_ROOT 는 /a/b 처럼 두 단계 이상의 단순한 경로여야 합니다"
}

valid_release() { [[ "$1" =~ $RELEASE_NAME ]] && [ -d "$PTYPE_ROOT/releases/$1" ]; }

# link_target current|previous → 릴리스 이름 (없으면 빈 값)
link_target() {
  local link="$PTYPE_ROOT/$1"
  [ -L "$link" ] || return 0
  basename "$(readlink "$link")"
}

# point_link current|previous <릴리스> — 링크를 한 번에 바꾼다(중간에 없는 순간이 없다)
point_link() {
  local link="${PTYPE_ROOT:?}/${1:?}" release="${2:?}"
  ln -sfn "releases/$release" "$link.new"
  mv -fh "$link.new" "$link"
}

# remove_release <릴리스> — 릴리스 폴더 하나를 지운다. 이름이 릴리스 모양일 때만, releases 아래에서만.
remove_release() {
  local name="${1:?}"
  [[ "$name" =~ $RELEASE_NAME ]] || die "릴리스 이름이 아니라 지우지 않습니다: $name"
  [ "$name" != "$(link_target current)" ] || die "지금 도는 릴리스는 지우지 않습니다: $name"
  rm -rf "${PTYPE_ROOT:?}/releases/${name:?}"
}

service_loaded() { launchctl print "$PTYPE_DOMAIN/$PTYPE_LABEL_PREFIX.$1" > /dev/null 2>&1; }

# tunnel_ready_code — Tunnel 상태 주소(/ready)의 응답 코드. Cloudflare 에 붙어 있으면 200, 닿지 않으면 000
tunnel_ready_code() {
  curl -s -m 5 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PTYPE_TUNNEL_METRICS_PORT/ready" 2> /dev/null || true
}

services_loaded() {
  local name
  for name in $PTYPE_SERVICES restart; do
    service_loaded "$name" || return 1
  done
}

# started <서비스> <릴리스> <요청 표시> — 그 릴리스가 그 요청을 받고 떴는가
started() {
  [ "$(tr '\n' ' ' < "$PTYPE_RUN_DIR/$1.started" 2> /dev/null)" = "$2 $3 " ]
}

# healthy <릴리스> — 웹이 그 릴리스의 화면을 주고, API 가 살아 있다고 답한다
healthy() {
  curl -fsS -m 5 "http://127.0.0.1:$PTYPE_WEB_PORT/" 2> /dev/null | grep -q "data-dpl-id=\"$1\"" || return 1
  curl -fsS -m 5 -o /dev/null "http://127.0.0.1:$PTYPE_API_PORT/api/v1/health" 2> /dev/null
}

# restart_and_wait <릴리스> — 두 서비스를 다시 띄워 달라고 하고, 그 릴리스로 답할 때까지 기다린다.
# 요청은 파일에 표시를 적는 것이다. 지켜보는 서비스(local.ptype.restart)가 아직 그 표시로 뜨지 않은
# 서비스에만 SIGTERM 을 보내고, launchd 가 다시 띄운다. launchd 가 파일 변화를 놓칠 수 있어 몇 초마다 다시 적는다.
restart_and_wait() {
  local id="$1" nonce waited=0 name pending
  nonce="$(date +%s)-$$-$RANDOM"
  while [ "$waited" -lt "$PTYPE_RESTART_WAIT" ]; do
    pending=false
    for name in $PTYPE_SERVICES; do
      started "$name" "$id" "$nonce" || pending=true
    done
    if $pending; then
      [ $((waited % 12)) -ne 0 ] || printf '%s\n' "$nonce" > "$PTYPE_CONTROL_DIR/restart"
    elif healthy "$id"; then
      return 0
    fi
    sleep 1
    waited=$((waited + 1))
  done
  return 1
}

# load_env_file <파일> — 이름=값 줄을 글자 그대로 환경변수로 올린다(파일을 명령으로 실행하지 않는다)
load_env_file() {
  local line name
  [ -r "$1" ] || return 0
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in '' | '#'*) continue ;; esac
    name=${line%%=*}
    case "$name" in
      '' | *[!A-Za-z0-9_]* | "$line") die "$1: 이름=값 모양이 아닌 줄이 있습니다" ;;
    esac
    export "$name=${line#*=}"
  done < "$1"
}

# ensure_tool bun|node <버전> — 정해 둔 버전의 실행 파일을 $PTYPE_ROOT/bin 에 둔다
ensure_tool() {
  local name="$1" want="$2" dst="$PTYPE_ROOT/bin/$1" src have
  have=$("$dst" --version 2> /dev/null || true)
  [ "${have#v}" != "$want" ] || return 0
  src=$(PATH="$PATH:$HOME/.bun/bin" command -v "$name" || true)
  [ -n "$src" ] || die "$name 을 찾지 못했습니다 (정해 둔 버전 $want). PATH 에 넣고 다시 실행하세요"
  have=$("$src" --version)
  [ "${have#v}" = "$want" ] || die "$name 버전이 다릅니다: 있는 것 ${have#v}, 정해 둔 것 $want (deploy/config.sh)"
  cp -f "$src" "$dst.new"
  chmod 755 "$dst.new"
  mv -f "$dst.new" "$dst"
  say "실행 파일을 복사했습니다: $name $want"
}

# 한 번에 하나만 배포 · 되돌리기
take_lock() {
  mkdir "$PTYPE_CONTROL_DIR/lock" 2> /dev/null || die "다른 배포가 진행 중입니다 ($PTYPE_CONTROL_DIR/lock). 끝난 것이 확실하면 그 폴더를 지우세요"
}
drop_lock() { rmdir "$PTYPE_CONTROL_DIR/lock" 2> /dev/null || true; }

# 최근 것부터 PTYPE_KEEP_RELEASES 개와 current · previous 를 남기고 지운다
prune_releases() {
  local cur prev name n=0
  cur=$(link_target current)
  prev=$(link_target previous)
  for name in $(ls -1 "$PTYPE_ROOT/releases" | sort -r); do
    [[ "$name" =~ $RELEASE_NAME ]] || continue
    n=$((n + 1))
    [ "$n" -gt "$PTYPE_KEEP_RELEASES" ] || continue
    [ "$name" != "$cur" ] && [ "$name" != "$prev" ] || continue
    remove_release "$name"
    say "오래된 릴리스를 지웠습니다: $name"
  done
}
