# 운영 구성 (`deploy/`)

맥미니에서 웹과 API를 돌리는 방법이다. 계획과 이유는 `docs/plan/stage3_plan.md`(항목 3-1)에 있다.

> 이 저장소는 공개 저장소다. 이 폴더에는 키 · 토큰 · 인증 파일을 두지 않는다. 값은 운영 서버의 파일에만 있다.
> 지금 범위는 **이 컴퓨터 안에서 도는 것**까지다. 밖으로 여는 일(Tunnel)은 3-2, 감시는 3-7에서 더한다.

## 1. 무엇이 어떻게 도는가

| 서비스 | 하는 일 | 듣는 곳 |
|---|---|---|
| `local.ptype.web` | 웹(Next.js `next start`) | `127.0.0.1:4310` |
| `local.ptype.api` | 상담 API(bun) | `127.0.0.1:4311` |
| `local.ptype.restart` | 배포 스크립트가 요청하면 위 둘에 멈춤 신호를 보낸다 | — |
| `local.ptype.logs` | 날마다 04:10에 로그를 날짜별로 옮기고 14일 지난 것을 지운다 | — |

- 넷 다 launchd의 system 영역에 등록한다. **부팅할 때 뜨고**(로그인하지 않아도), 웹 · API는 **죽으면 다시 뜬다.**
- 웹 · API · 로그 정리는 서비스 전용 계정 `_ptype`으로 돈다. 로그인할 수 없는 계정이고, 릴리스 폴더는 읽기만 한다.
- 웹과 API는 `127.0.0.1`에서만 듣는다. 같은 집 네트워크의 다른 기기에서도 닿지 않는다.
- 이름 · 포트 · 폴더는 `deploy/config.sh` 한 곳에 있다.

```
/opt/ptype/
 ├ releases/<날짜-시각-커밋>/   꺼낸 코드 + 설치 + 빌드 결과 (최근 셋)
 ├ current  → releases/…        지금 도는 릴리스
 ├ previous → releases/…        바로 전 릴리스 (되돌리기의 기본 대상)
 ├ bin/                         bun · node 실행 파일 (config.sh 에 적은 버전)
 ├ env/production.env           비밀 값. 관리자만 고치고 서비스 계정만 읽는다
 ├ env/build.env                공개 값. 웹을 빌드할 때 읽는다
 ├ data/                        사용 한도 카운터(서비스 계정만 본다) · 분석 이벤트 카운터(횟수뿐, 관리자 그룹이 읽는다). 배포해도 남는다
 ├ logs/                        api.log · web.log (+ 날짜별). 본문 · 주소 · 기기 id 없음
 ├ run/                         서비스의 HOME · 임시 파일 · 뜬 릴리스 표시
 └ control/                     배포하는 계정이 쓰는 곳 (다시 띄우기 요청 · 잠금)
```

## 2. 처음 한 번

`sudo`가 붙은 명령은 관리자 암호가 필요하다. **사용자가 직접 실행한다.**

| 순서 | 명령 | 하는 일 |
|---|---|---|
| 1 | `sudo deploy/setup.sh prepare` | 서비스 계정 `_ptype`, `/opt/ptype` 폴더, 운영 값 파일의 틀을 만든다 |
| 2 | `sudo nano /opt/ptype/env/production.env` | 값을 채운다(§5). 이름과 설명은 `deploy/production.env.example` |
| 3 | `deploy/release.sh` | 첫 릴리스를 만든다(`sudo` 없이). 서비스가 아직 없으므로 준비만 하고 끝난다 |
| 4 | `sudo deploy/setup.sh services` | 서비스 넷을 등록하고 띄운다 |
| 5 | `deploy/status.sh` | 웹 · API가 200으로 답하는지 본다 |
| 6 | 맥을 재부팅하고, 로그인 화면에서 **2분쯤 기다렸다가** 로그인한 뒤 `deploy/status.sh` | 웹 · API가 200이고, "뜬 시각"이 로그인한 시각보다 앞이면 로그인 없이 뜬 것이다 |

실제 Turnstile 키는 도메인이 있어야 만들 수 있다(3-2). 그 전에 이 순서를 밟으려면 2번에서 `SESSION_SECRET`만 진짜로 만들고 나머지 셋에는 아무 글자나 자리 값으로 넣는다. 서비스가 뜨고 다시 뜨는지까지 볼 수 있고, 상담은 되지 않는다(밖으로 열지 않았으므로 문제없다).

`setup.sh`가 관리자 권한으로 하는 일은 이것뿐이다.
- `prepare`: `dscl`로 계정과 그룹을 하나씩 만든다(번호는 350 ~ 399 중 빈 것, 셸 `/usr/bin/false`, 집 `/var/empty`, 로그인 화면에 숨김). `/opt/ptype` 아래 폴더를 만들고 주인 · 권한을 정한다. 운영 값 파일이 없을 때만 틀을 복사한다(있으면 건드리지 않는다).
- `services`: `/Library/LaunchDaemons/local.ptype.{api,web,restart,logs}.plist` 넷을 쓰고 `launchctl bootstrap system`으로 올린다.
- `stop`: 그 넷을 내리고 plist를 지운다.

관리자 권한으로 **도는** 것은 `local.ptype.restart` 하나이고, 그 내용은 plist 안의 한 줄이다(요청 표시를 읽어 아직 그 표시로 뜨지 않은 서비스에 `launchctl kill SIGTERM`). 저장소나 릴리스 폴더의 파일을 관리자 권한으로 실행하지 않는다.

## 3. 배포 · 되돌리기

모두 `sudo` 없이, 작업 폴더(이 저장소)에서 실행한다.

| 하려는 일 | 명령 |
|---|---|
| 배포 (기본은 `main`) | `deploy/release.sh` 또는 `deploy/release.sh <커밋>` |
| 바로 전 릴리스로 되돌리기 | `deploy/rollback.sh` |
| 정한 릴리스로 되돌리기 | `deploy/rollback.sh <릴리스 이름>` |
| 릴리스는 그대로 두고 다시 띄우기 | `deploy/restart.sh` |
| 상태 보기 | `deploy/status.sh` |

`release.sh`가 하는 일(1분쯤):

1. 정한 커밋을 새 릴리스 폴더에 꺼낸다(`git archive`. 커밋하지 않은 변경은 들어가지 않는다)
2. `bun install --frozen-lockfile` → `bun run check` → `bun run build`. 하나라도 실패하면 **아무것도 바꾸지 않고** 멈춘다
3. 시운전: 새 릴리스를 다른 포트(4320 · 4321)에 잠깐 띄워 화면 셋과 `/api/v1/health`를 본다
4. `current` 링크를 바꾸고 서비스를 다시 띄운다. 끊기는 시간은 1초쯤이다
5. 새 릴리스로 답하는지 90초까지 기다린다. 답하지 않으면 **이전 릴리스로 되돌리고** 실패로 끝난다(실패한 릴리스 폴더는 살펴보라고 남겨 둔다)
6. 최근 릴리스 셋과 `current` · `previous`를 남기고 지운다

알아 둘 것
- 다시 띄울 때 API는 새 요청을 받지 않고 **받던 답변은 끝까지 보낸 뒤**(25초까지) 끝난다. 그 사이의 새 요청은 실패하고 화면에는 "연결이 잘 안 돼요"가 뜬다.
- 릴리스마다 표시(`NEXT_DEPLOYMENT_ID`)가 달라, 옛 화면을 열어 둔 채 새 릴리스를 만나면 브라우저가 화면을 새로 불러온다.
- 빌드에 쓰는 공개 값은 `/opt/ptype/env/build.env`에 있다(봇 확인 사이트 키 · 대표 주소 `SITE_URL` · 검색 허용 `SITE_INDEXING`). 고치면 다시 배포해야 반영된다(묶음에 박힌다). `SITE_INDEXING=on`은 일반 공개를 승인받은 뒤에만 넣는다 — 그 전에는 사이트 전체가 검색에서 빠진다.
- 배포는 한 번에 하나만 된다. 중간에 끊겨 잠금이 남았으면 안내대로 `/opt/ptype/control/lock` 폴더를 지운다.

## 4. 잘 안 될 때

| 보이는 것 | 볼 곳 |
|---|---|
| `status.sh`에서 서비스가 "등록되지 않음" | `sudo deploy/setup.sh services` |
| 웹 또는 API가 200이 아님 | `/opt/ptype/logs/web.log` · `api.log` 끝부분. 실행 스크립트가 뜨지 못한 이유도 여기에 찍힌다 |
| API가 계속 죽었다 뜬다(`last exit code`가 1 또는 78) | 운영 값이 빠졌거나 모양이 틀렸다. `api.log`에 어느 이름인지 나온다(값은 찍지 않는다) |
| 배포가 "답하지 않았습니다"로 끝남 | 이미 이전 릴리스로 되돌아가 있다. 남은 릴리스 폴더의 `check.log` · `build.log`와 위 로그를 본다 |
| 설치 · 검사 · 빌드 실패 | 화면에 찍힌 로그 끝부분. 바뀐 것은 없다 |

죽은 서비스는 launchd가 다시 띄운다. 뜬 지 10초 안에 또 죽으면 10초쯤 간격을 두고 다시 띄운다.

## 5. 운영 값

`/opt/ptype/env/production.env` — 주인 `root`, 서비스 계정만 읽는다. 값은 이 파일에만 적는다(저장소 · 문서 · 채팅 · 로그 어디에도 적지 않는다).

| 이름 | 메모 |
|---|---|
| `SESSION_SECRET` | 32자 이상의 무작위 값(예: `openssl rand -hex 32`의 결과). 바꾸면 그날의 사용 한도 기록이 처음부터 시작한다 |
| `TURNSTILE_SECRET_KEY` | 실제 키. 시험용 키면 API가 뜨지 않는다 |
| `CLOUDFLARE_ACCOUNT_ID` · `CLOUDFLARE_API_TOKEN` | 운영용으로 따로 만든 토큰(Workers AI 실행 권한만) |
| `API_CLIENT_IP_HEADER` | Tunnel을 붙인 뒤에 `cf-connecting-ip`로 켠다(3-2). 그 전에는 두지 않는다 |

- 한 줄에 `이름=값`. 따옴표를 쓰지 않는다. 값은 글자 그대로 쓰인다(파일을 명령으로 실행하지 않는다).
- 운영 모드(`NODE_ENV=production`) · 듣는 주소와 포트 · 카운터 위치는 실행 스크립트(`deploy/bin/run-api.sh`)가 정한다. 파일에 적어도 쓰이지 않는다.
- 고친 뒤에는 `deploy/restart.sh`.
- 웹 프로세스는 이 파일을 읽지 않는다.

## 6. 로그

- `/opt/ptype/logs/api.log`: 요청 한 건에 JSON 한 줄(시각 · 경로 · 상태 · 걸린 시간 · 상담사 · 토큰 수). 상담 본문 · 주소 · 헤더 · 기기 id · 키는 없다.
- `/opt/ptype/logs/web.log`: 웹 서버가 뜰 때의 줄과 오류. 요청은 찍지 않는다.
- 두 파일 모두 서비스가 뜰 때마다 `시작: 릴리스 …` 줄이 시각과 함께 찍힌다.
- 날마다 `api.log.YYYYMMDD` · `web.log.YYYYMMDD`로 옮기고 14일 지난 것을 지운다.
- 관리자 그룹(`admin`)이 읽을 수 있다. 예: `tail -f /opt/ptype/logs/api.log`

### 분석 이벤트 횟수 보기

```sh
deploy/events.sh              # 최근 7일의 합계
deploy/events.sh --days 30    # 최근 30일
deploy/events.sh --daily      # 날짜별 줄도 같이
```

- `/opt/ptype/data/events.sqlite`에 **날짜 · 이벤트 이름 · 정해진 속성 값마다의 횟수**만 있다(검사를 시작한 수 · 쪽마다 도달한 수 · 끝낸 수와 유형 · 공유 · 상담 진입 · 보낸 메시지 수 · 위기 안내 카드가 뜬 수 등 12종). 기기 id · 주소 · 시각 · 내용은 없고, 누가 무엇을 이어서 했는지도 알 수 없다.
- 읽기만 한다. 관리자 그룹(`admin`) 계정이면 `sudo` 없이 된다. 같은 폴더의 `usage.sqlite`(사용 한도 카운터)는 서비스 계정만 읽는다.
- 횟수는 **대략의 값**이다. 봇 확인 없이 받으므로 누가 일부러 부풀릴 수 있고(한 회선에서 1분에 정해 둔 횟수까지만 받는다), 광고 차단 도구가 막으면 빠진다.
- 배포해도 남는다. 지우려면 서비스를 멈춘 뒤 파일을 지운다(다시 뜨면 0부터 센다).

## 7. 연습 (관리자 권한 없이)

같은 스크립트를 내 계정의 launchd 영역에서 돌려 볼 수 있다. 운영 폴더와 섞이지 않게 **저장소 밖의 빈 폴더**와 다른 포트를 쓴다.

```sh
mkdir -p ~/ptype-rehearsal
cat > ~/ptype-rehearsal/config.local.sh << EOF
PTYPE_ROOT=$HOME/ptype-rehearsal/root
PTYPE_USER=$(id -un)
PTYPE_DOMAIN=gui/$(id -u)
PTYPE_WEB_PORT=4410
PTYPE_API_PORT=4411
PTYPE_SMOKE_WEB_PORT=4420
PTYPE_SMOKE_API_PORT=4421
EOF
export PTYPE_CONFIG_LOCAL=~/ptype-rehearsal/config.local.sh
deploy/setup.sh prepare      # 그다음 root/env/production.env 를 채운다
deploy/release.sh
deploy/setup.sh services
deploy/status.sh
deploy/setup.sh stop         # 끝나면 내린다
```

연습에서는 서비스가 내 계정으로 돌고(서비스 계정 없음), 로그인해 있을 때만 뜬다. 운영과 다른 점은 이 둘뿐이다.

## 8. 내리기 · 지우기

- 서비스만 내리기: `sudo deploy/setup.sh stop` (폴더 · 계정 · 데이터는 남는다. 다시 올리려면 `sudo deploy/setup.sh services`)
- 모두 지우려면, 서비스를 내린 뒤 사용자가 직접:
  - `/opt/ptype` 폴더 지우기(사용 한도 카운터와 로그도 같이 없어진다)
  - 계정 · 그룹 지우기: `sudo dscl . -delete /Users/_ptype` · `sudo dscl . -delete /Groups/_ptype`

## 9. 파일

| 파일 | 내용 |
|---|---|
| `config.sh` | 이름 · 폴더 · 포트 · 실행 파일 버전 |
| `lib.sh` | 스크립트들이 같이 쓰는 함수 |
| `setup.sh` | 처음 한 번의 준비 · 서비스 등록 · 내리기(관리자 권한) |
| `release.sh` · `rollback.sh` · `restart.sh` · `status.sh` | 배포 · 되돌리기 · 다시 띄우기 · 상태 |
| `events.sh` | 분석 이벤트 횟수 보기(읽기만) |
| `bin/run-api.sh` · `bin/run-web.sh` · `bin/rotate-logs.sh` | 서비스가 실행하는 스크립트(릴리스 폴더의 것이 돈다) |
| `production.env.example` · `build.env.example` | 운영 값 파일의 틀(이름만) |

고친 뒤에는 `bun run check`(`scripts/deploy.test.ts`가 문법 · 실행 권한 · 틀 파일에 값이 없는지를 본다).
