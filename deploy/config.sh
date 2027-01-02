# 운영 구성의 이름 · 폴더 · 포트 (docs/plan/stage3_plan.md §3). sh 와 bash 가 같이 읽는다.
# 비밀 값은 여기 없다. 값은 저장소 밖의 운영 값 파일(PTYPE_ENV_FILE)에만 둔다.
#
# 연습할 때만: PTYPE_CONFIG_LOCAL 에 적어 준 파일을 먼저 읽어 아래 값을 바꾼다(deploy/README.md "연습").
# 운영에서는 이 변수를 쓰지 않는다.
if [ -n "${PTYPE_CONFIG_LOCAL:-}" ]; then
  . "$PTYPE_CONFIG_LOCAL"
fi

: "${PTYPE_ROOT:=/opt/ptype}"            # 운영 폴더. 작업 폴더와 다르다
: "${PTYPE_USER:=_ptype}"                # 서비스 전용 계정 · 그룹 (로그인하지 못한다)
: "${PTYPE_DOMAIN:=system}"              # launchd 영역. system = 부팅할 때 뜬다
: "${PTYPE_WEB_PORT:=4310}"              # 웹. 127.0.0.1 에서만 듣는다
: "${PTYPE_API_PORT:=4311}"              # API. 127.0.0.1 에서만 듣는다
: "${PTYPE_SMOKE_WEB_PORT:=4320}"        # 시운전용 (릴리스를 바꾸기 전에 잠깐 띄워 본다)
: "${PTYPE_SMOKE_API_PORT:=4321}"
: "${PTYPE_KEEP_RELEASES:=3}"            # 남겨 둘 릴리스 수
: "${PTYPE_LOG_DAYS:=14}"                # 로그 보관 일수 (본문은 원래 없다)
: "${PTYPE_RESTART_WAIT:=90}"            # 다시 띄운 뒤 답할 때까지 기다리는 시간(초)

# 실행 파일 버전. 빌드와 실행에 같은 것을 쓴다($PTYPE_ROOT/bin 에 복사해 둔다)
: "${PTYPE_BUN_VERSION:=1.5.0}"
: "${PTYPE_NODE_VERSION:=22.23.5}"

: "${PTYPE_ENV_FILE:=$PTYPE_ROOT/env/production.env}"   # 비밀 값. API 만 읽는다
: "${PTYPE_BUILD_ENV_FILE:=$PTYPE_ROOT/env/build.env}"  # 공개 값. 웹을 빌드할 때 읽는다
: "${PTYPE_DATA_DIR:=$PTYPE_ROOT/data}"       # 사용 한도 카운터. 배포해도 남는다
: "${PTYPE_LOG_DIR:=$PTYPE_ROOT/logs}"
: "${PTYPE_RUN_DIR:=$PTYPE_ROOT/run}"         # 서비스의 HOME · 임시 파일 · 뜬 릴리스 표시
: "${PTYPE_CONTROL_DIR:=$PTYPE_ROOT/control}" # 배포하는 사람이 쓰는 곳 (다시 띄우기 요청 · 잠금)

# Tunnel(cloudflared). 설정 · 인증 파일은 이 폴더에 둔다(deploy/README.md §16)
: "${PTYPE_TUNNEL_DIR:=$PTYPE_ROOT/tunnel}"
: "${PTYPE_TUNNEL_CONFIG_FILE:=$PTYPE_TUNNEL_DIR/config.yml}"
: "${PTYPE_TUNNEL_CREDENTIALS_FILE:=$PTYPE_TUNNEL_DIR/credentials.json}"
: "${PTYPE_TUNNEL_METRICS_PORT:=20241}"  # Tunnel 상태 주소(/ready). 127.0.0.1 에서만 듣는다

PTYPE_LABEL_PREFIX=local.ptype
PTYPE_SERVICES="api web"                 # 서비스 이름 = $PTYPE_LABEL_PREFIX.<이름>
