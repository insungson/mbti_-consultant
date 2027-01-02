# 운영 구성 (`deploy/`)

맥미니에서 웹과 API를 돌리는 방법이다. 계획과 이유는 `docs/plan/stage3_plan.md`(항목 3-1)에 있다.

> 이 저장소는 공개 저장소다. 이 폴더에는 키 · 토큰 · 인증 파일을 두지 않는다. 값은 운영 서버의 파일에만 있다.
> §2 ~ §15는 **이 컴퓨터 안에서 도는 것**까지다. 밖으로 여는 일(Tunnel, 주소 `mindpersona.app`)은 3-2에서 한다 — 순서는 §16.
> 처음이면 §2 → §13(맥미니 설정) → §3. 문제가 생기면 §10(장애 때 볼 순서). 감시는 §14.

## 1. 무엇이 어떻게 도는가

| 서비스 | 하는 일 | 듣는 곳 |
|---|---|---|
| `local.ptype.web` | 웹(Next.js `next start`) | `127.0.0.1:4310` |
| `local.ptype.api` | 상담 API(bun) | `127.0.0.1:4311` |
| `local.ptype.restart` | 배포 스크립트가 요청하면 위 둘에 멈춤 신호를 보낸다 | — |
| `local.ptype.logs` | 날마다 04:10에 로그를 날짜별로 옮기고 14일 지난 것을 지운다 | — |
| `local.ptype.tunnel` | (Tunnel을 연결할 때만 등록) Cloudflare Tunnel 프로그램. `sudo deploy/setup.sh tunnel …`로 등록하고 `tunnel-stop`으로 내린다(§16). 위 넷의 등록 · 내리기와 따로다 | 상태 `127.0.0.1:20241/ready` |

- 모두 launchd의 system 영역에 등록한다. **부팅할 때 뜨고**(로그인하지 않아도), 웹 · API · Tunnel은 **죽으면 다시 뜬다.**
- 웹 · API · 로그 정리 · Tunnel은 서비스 전용 계정 `_ptype`으로 돈다. 로그인할 수 없는 계정이고, 릴리스 폴더는 읽기만 한다.
- 웹과 API는 `127.0.0.1`에서만 듣는다. 같은 집 네트워크의 다른 기기에서도 닿지 않는다.
- 이름 · 포트 · 폴더는 `deploy/config.sh` 한 곳에 있다.

```
/opt/ptype/
 ├ releases/<날짜-시각-커밋>/   꺼낸 코드 + 설치 + 빌드 결과 (최근 셋)
 ├ current  → releases/…        지금 도는 릴리스
 ├ previous → releases/…        바로 전 릴리스 (되돌리기의 기본 대상)
 ├ bin/                         bun · node 실행 파일 (config.sh 에 적은 버전) · cloudflared 복사본 (Tunnel 을 등록하면)
 ├ env/production.env           비밀 값. 관리자만 고치고 서비스 계정만 읽는다
 ├ env/build.env                공개 값. 웹을 빌드할 때 읽는다
 ├ data/                        사용 한도 카운터(서비스 계정만 본다) · 분석 이벤트 카운터(횟수뿐, 관리자 그룹이 읽는다). 배포해도 남는다
 ├ logs/                        api.log · web.log (+ 날짜별). 본문 · 주소 · 기기 id 없음. Tunnel 을 등록하면 tunnel.log 도
 ├ run/                         서비스의 HOME · 임시 파일 · 뜬 릴리스 표시
 ├ control/                     배포하는 계정이 쓰는 곳 (다시 띄우기 요청 · 잠금)
 └ tunnel/                      Tunnel 을 등록하면: 경로 규칙 · 인증 파일 (§16). 관리자만 고치고 서비스 계정만 읽는다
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

실제 Turnstile 키를 아직 만들지 않았으면(§16의 8번) 2번에서 `SESSION_SECRET`만 진짜로 만들고, `TURNSTILE_HOSTNAMES`에는 `example.com`을, 나머지 셋에는 아무 글자나 자리 값으로 넣는다. 서비스가 뜨고 다시 뜨는지까지 볼 수 있고, 상담은 되지 않는다(밖으로 열지 않았으므로 문제없다).

`setup.sh`가 관리자 권한으로 하는 일은 이것뿐이다.
- `prepare`: `dscl`로 계정과 그룹을 하나씩 만든다(번호는 350 ~ 399 중 빈 것, 셸 `/usr/bin/false`, 집 `/var/empty`, 로그인 화면에 숨김). `/opt/ptype` 아래 폴더를 만들고 주인 · 권한을 정한다. 운영 값 파일이 없을 때만 틀을 복사한다(있으면 건드리지 않는다).
- `services`: `/Library/LaunchDaemons/local.ptype.{api,web,restart,logs}.plist` 넷을 쓰고 `launchctl bootstrap system`으로 올린다.
- `stop`: 그 넷을 내리고 plist를 지운다.
- `tunnel`(Tunnel을 연결할 때, §16): `/opt/ptype/tunnel` 폴더를 만들고 인증 파일 · 설정 파일을 그 안에 둔다(주인 root, 서비스 계정만 읽는다). `tunnel.log`를 만든다. `/Library/LaunchDaemons/local.ptype.tunnel.plist`를 쓰고 `launchctl bootstrap system`으로 올린다. `cloudflared`를 실행해 보는 일(버전 · 설정 문법 확인)과 `/opt/ptype/bin`에 복사하는 일은 **`sudo`로 실행한 계정으로 낮춰서** 한다.
- `tunnel-stop`: Tunnel 서비스를 내리고 그 plist를 지운다.

관리자 권한으로 **도는** 서비스는 `local.ptype.restart` 하나이고, 그 내용은 plist 안의 한 줄이다(요청 표시를 읽어 아직 그 표시로 뜨지 않은 서비스에 `launchctl kill SIGTERM`). 저장소나 릴리스 폴더의 파일을 관리자 권한으로 실행하지 않는다.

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
| `TURNSTILE_HOSTNAMES` | 봇 확인을 받아 주는 사이트 주소 이름(비밀이 아니다). `https://` · 포트 · 경로 없이 이름만, 여럿이면 쉼표로(예: `example.com,www.example.com`). **없으면 API가 뜨지 않는다.** Turnstile 위젯에 등록한 주소와 같아야 한다 — 다르면 아무도 봇 확인을 통과하지 못한다 |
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
- `/opt/ptype/logs/tunnel.log`(Tunnel을 등록했을 때): `cloudflared`가 찍는 줄 — Cloudflare와 연결이 붙고 끊긴 것 · 오류. 기본 수준(info)으로 돌려 요청마다의 줄은 찍지 않는다(요청 주소는 debug 수준에서만 찍는다고 도움말에 있다). **오류 줄에 무엇이 찍히는지는 3-2에서 실제 로그로 확인한다.**
- 날마다 `api.log.YYYYMMDD` · `web.log.YYYYMMDD` · `tunnel.log.YYYYMMDD`로 옮기고 14일 지난 것을 지운다.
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

**Tunnel 명령 연습** — `setup.sh tunnel`을 그대로 돌리면 진짜 `cloudflared`가 내 계정의 서비스로 떠서 Cloudflare에 붙으려 한다. 연습에서는 **가짜 실행 파일**로 바꿔 돌린다.

```sh
# config.local.sh 에 더한다: 운영과 다른 상태 포트
#   PTYPE_TUNNEL_METRICS_PORT=20391
# 가짜 실행 파일: `--version` 과 `ingress validate` 에는 0 으로 끝나고, `run` 이면 머무는 짧은 스크립트를 연습 폴더에 둔다
export PTYPE_CLOUDFLARED=~/ptype-rehearsal/fake-cloudflared
deploy/setup.sh tunnel ptype example.com ~/ptype-rehearsal/fake-credentials.json
deploy/status.sh
deploy/setup.sh tunnel-stop  # 끝나면 내린다
```

설정 문법만 볼 때는 서비스를 띄울 필요가 없다(네트워크를 쓰지 않는다). 설정은 파일로 넘긴다 — `<( … )`로 넘기면 `cloudflared`가 내용을 제대로 읽지 못한다.

```sh
deploy/tunnel-config.sh ptype example.com > ~/ptype-rehearsal/config.yml
cloudflared tunnel --config ~/ptype-rehearsal/config.yml ingress validate
cloudflared tunnel --config ~/ptype-rehearsal/config.yml ingress rule https://example.com/api/v1/health
```

## 8. 내리기 · 지우기

- 서비스만 내리기: `sudo deploy/setup.sh stop` (폴더 · 계정 · 데이터는 남는다. 다시 올리려면 `sudo deploy/setup.sh services`). Tunnel은 따로 내린다: `sudo deploy/setup.sh tunnel-stop`(§16)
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
| `events.sh` · `usage.sh` | 분석 이벤트 횟수 · 상담 사용량 보기(읽기만) |
| `host-check.sh` | 맥미니 설정 점검(읽기만, §13) |
| `tunnel-config.sh` | Tunnel 설정 파일의 내용을 찍는다(읽기만, §16). `setup.sh tunnel`도 이 규칙으로 설정을 만든다 |
| `setup.sh tunnel` · `tunnel-stop` | Tunnel 서비스 등록(`cloudflared` 복사 · 설정 · 인증 파일 · 로그, 폴더 `/opt/ptype/tunnel`) · 내리기(관리자 권한) |
| `bin/run-api.sh` · `bin/run-web.sh` · `bin/rotate-logs.sh` | 서비스가 실행하는 스크립트(릴리스 폴더의 것이 돈다) |
| `production.env.example` · `build.env.example` | 운영 값 파일의 틀(이름만) |

고친 뒤에는 `bun run check`(`scripts/deploy.test.ts`가 문법 · 실행 권한 · 틀 파일에 값이 없는지를 본다).

## 10. 장애 때 볼 순서

알림을 받았거나 "안 열려요"를 들었을 때, 위에서부터 본다.

| 순서 | 볼 것 | 어떻게 | 원인이 여기면 |
|---|---|---|---|
| 1 | 밖에서 정말 안 열리나 | 휴대전화를 와이파이에서 떼고(데이터망) 사이트를 연다 | 열리면 집 네트워크 안에서만 생긴 문제다 |
| 2 | 맥미니가 켜져 있고 인터넷이 되나 | 맥미니에서 아무 사이트나 연다 | 꺼져 있었다면 켠다(서비스는 저절로 뜬다). 인터넷이 끊겼으면 공유기 · 통신사 |
| 3 | 웹 · API가 떠 있나 | `deploy/status.sh` — 둘 다 200이어야 한다 | 200이 아니면 §4의 표. 방금 배포했다면 `deploy/rollback.sh` |
| 4 | Tunnel이 붙어 있나 | `deploy/status.sh`의 `서비스 tunnel` · `Tunnel /ready`(200이어야 한다). 아니면 `/opt/ptype/logs/tunnel.log` 끝부분 | 맥미니 안에서는 200인데 밖에서 안 열리면 여기다. 등록이 빠졌거나 죽었으면 §16의 "다시 연다" |
| 5 | 상담만 안 되나 | `deploy/usage.sh` — 오늘 줄의 "한도에 걸림 / 제공자 실패" | 아래 표 |

밖에서 보이는 화면으로 가늠하기(Cloudflare가 보여 주는 영어 화면이다. 무료 플랜에서는 바꿀 수 없다)

| 보이는 것 | 뜻 |
|---|---|
| Cloudflare 오류 1033 | Tunnel이 끊겼다: 맥미니가 꺼졌거나, 인터넷이 끊겼거나, Tunnel 프로그램이 죽었다 |
| Cloudflare 오류 502 | Tunnel은 붙어 있는데 웹 서버가 답하지 않는다 → `deploy/status.sh` |
| 화면은 뜨는데 상담에서 "연결이 잘 안 돼요" | API가 죽었거나 모델 제공자에 닿지 못했다 |
| 상담에서 "오늘은 … 잠시 쉬고 있어요" | 서비스 전체의 하루 상한에 닿았다. 한국 시간 오전 9시에 풀린다(고장이 아니다) |

상담만 안 될 때(`deploy/usage.sh`의 오늘 줄)

| 숫자 | 뜻 | 할 일 |
|---|---|---|
| `global`이 많다 | 전체 하루 상한에 닿았다 | 기다리거나 §12의 유료 전환을 검토한다 |
| `device` · `ip` · `burst` | 한 기기 · 한 회선의 한도. 정상 동작이다 | 한 회선에서 유난히 많으면 누가 몰아 쓰는 것이다(한도가 막고 있다) |
| 제공자 실패 `http` | Cloudflare가 오류를 돌려줬다 | Cloudflare 화면에서 Workers AI 사용량(뉴런)과 토큰이 살아 있는지 본다. 무료 한도(하루 10,000뉴런)를 다 썼으면 오전 9시까지 기다린다 |
| 제공자 실패 `timeout` · `network` · `stream` | 모델이 느리거나 연결이 끊겼다 | 잠깐이면 둔다. 이어지면 Cloudflare 상태 화면을 본다 |
| 봇 확인 실패가 통과보다 많다 | Turnstile 키가 틀렸거나 봇이 몰렸다 | `api.log`에 `verification_unavailable`이 있으면 키 문제다(§11) |
| 봇 확인에 "주소가 맞지 않음"이 있다 | 통과가 0이면 `TURNSTILE_HOSTNAMES`를 잘못 적었다. 통과도 있으면 누가 다른 사이트에서 받은 토큰을 가져와 쓴 것이다(막혔다) | 앞의 경우: `api.log`에서 서버가 뜰 때 찍은 "봇 확인을 받아 주는 주소" 줄을 사이트 주소와 견준다 → 운영 값 파일을 고치고 `deploy/restart.sh` |
| 요청이 0인데 방문은 있다 | 화면이 API에 닿지 못한다 | 3번 · 4번으로 돌아간다 |

## 11. 키 바꾸기

값은 `/opt/ptype/env/production.env`(운영 값)와 `/opt/ptype/env/build.env`(빌드 값)에만 있다. 고칠 때 관리자 권한이 필요하고 **사용자가 직접** 한다. 값은 채팅 · 문서 · 커밋에 적지 않는다.

| 무엇 | 순서 | 바꾸면 생기는 일 |
|---|---|---|
| `SESSION_SECRET` | 새 값을 만든다(32자 이상 무작위) → 운영 값 파일 → `deploy/restart.sh` | 쓰던 통과 표시가 모두 무효가 된다(화면이 알아서 봇 확인을 다시 받는다. 사용자는 거의 못 느낀다). 그날의 기기 · 회선 한도가 0부터 다시 센다(전체 상한은 그대로) |
| `CLOUDFLARE_API_TOKEN` | Cloudflare 화면에서 새 토큰을 만든다(Workers AI 실행 권한만) → 운영 값 파일 → `deploy/restart.sh` → 상담이 되는지 본 뒤 **옛 토큰을 지운다** | 없음. 순서를 지키면 끊기지 않는다 |
| `TURNSTILE_SECRET_KEY` | Cloudflare 화면의 Turnstile 위젯에서 비밀 키를 바꾼다 → 운영 값 파일 → `deploy/restart.sh` | 바꾼 순간부터 파일을 고쳐 다시 띄울 때까지 새로 상담을 시작하는 사람이 "확인 절차를 마치지 못했어요"를 본다. 짧게 끝낸다 |
| `TURNSTILE_HOSTNAMES` | 운영 값 파일 → `deploy/restart.sh`. 사이트 주소를 바꾸거나 더할 때만(Turnstile 위젯의 주소 목록도 같이) | 틀리게 적으면 새로 상담을 시작하는 사람이 모두 "확인 절차를 마치지 못했어요"를 본다. 고친 뒤 직접 상담을 한 번 시작해 본다 |
| Turnstile 사이트 키(`NEXT_PUBLIC_TURNSTILE_SITE_KEY`) | 빌드 값 파일 → `deploy/release.sh`(다시 빌드해야 한다) | 위젯을 새로 만들었을 때만 바꾼다. 비밀 키와 짝이 맞아야 한다 |

- 키가 새어 나갔다고 의심되면 위 셋을 모두 바꾼다. 로그와 카운터에는 키가 없다(찍지 않는다).
- 운영 값 파일을 고친 뒤 `deploy/restart.sh`가 "답하지 않았습니다"로 끝나면 값의 모양이 틀린 것이다. `api.log` 끝에 어느 이름인지 나온다.

## 12. 사용량 보기 · 유료로 바꾸기

| 보고 싶은 것 | 명령 · 곳 |
|---|---|
| 상담 요청 · 답한 수 · 한도에 걸린 수 · 제공자 실패 · 토큰 수(날짜별) | `deploy/usage.sh` 또는 `deploy/usage.sh --days 14` (로그가 남아 있는 14일까지) |
| 검사 시작 · 완료 · 공유 · 상담 진입 같은 화면 쪽 횟수 | `deploy/events.sh` (§6) |
| 실제로 쓴 뉴런과 남은 무료 한도 | Cloudflare 화면 → Workers AI → 사용량. 우리 쪽에서는 셀 수 없다 |

- `usage.sh`의 마지막 줄이 "오늘 모델이 답한 수 / 전체 상한"이다. 이 숫자가 며칠 이어서 상한에 닿으면 유료 전환을 검토할 때다.
- 무료 한도(하루 10,000뉴런)는 **평가 실행 · 확인 호출과 같이 쓴다.** 운영 중에 상담 평가를 돌리면 그날 사용자가 쓸 몫이 준다. 운영용 토큰과 평가용 토큰을 따로 둬도 한도는 계정 하나다.

유료로 바꾸는 순서(`docs/plan/stage2_plan.md` §7)

1. Cloudflare 화면에서 Workers Paid 플랜을 켠다(결제 — 사용자가 직접).
2. `data/chat-limits.json`의 `usage.globalPerDay`를 비용에 맞춰 올린다. 가늠: 길게 이어진 대화 한 건이 약 58뉴런이었다(2-2 실측). 하루 1,000건이면 한 달에 약 $14 + 기본료 $5쯤이다 — 올리기 전에 그때의 가격표로 다시 계산한다.
3. 커밋하고 `deploy/release.sh`(이 숫자는 저장소의 파일이라 다시 띄우기만으로는 바뀌지 않는다).
4. 며칠 동안 `deploy/usage.sh`와 Cloudflare 화면의 청구 예상액을 같이 본다.

- 기기당 하루 · 회선당 하루 한도(`perDevicePerDay` · `perIpPerDay`)는 한 사람이 비용을 몰아 쓰지 못하게 하는 값이다. 전체 상한을 올릴 때 같이 올리지 않는다.
- `data/ai-providers.json`의 `request.temperature` · `maxTokens` · `extraBody`는 평가 조건이라 비용 때문에 바꾸지 않는다.

## 13. 맥미니 설정

`deploy/host-check.sh`가 아래를 읽어서 알려 준다(아무것도 바꾸지 않는다). "확인"이 나오면 이 표대로 고친다. 고치는 명령은 **사용자가 직접** 실행한다.

| 볼 것 | 왜 | 고치는 법 |
|---|---|---|
| 정전 뒤 저절로 켜짐 | 전기가 나갔다 돌아왔을 때 아무도 없어도 서버가 살아난다 | `sudo pmset -a autorestart 1` |
| 잠자기 끔 | 잠든 동안에는 사이트가 답하지 않는다 | `sudo pmset -a sleep 0` (화면만 꺼지는 것은 괜찮다) |
| 디스크 잠금(FileVault) 끔 | 켜져 있으면 재부팅 뒤 누가 암호를 넣기 전까지 서비스가 뜨지 않는다 | 끄려면 시스템 설정 → 개인정보 보호 및 보안 → FileVault. **켜 두기로 한다면** 재부팅할 때마다 직접 암호를 넣어야 한다는 것을 감수한다(이 서버의 디스크에는 대화 내용이 없고, 운영 값 파일에 키가 있다) |
| macOS 자동 업데이트 | 켜 두면 밤사이 저절로 재시작할 수 있다. 서비스는 부팅하면 다시 뜨고 그동안 몇 분 끊긴다 | 켜 두기를 권한다(보안 업데이트). 재시작 뒤 `deploy/status.sh`로 한 번 본다. 끄려면 시스템 설정 → 일반 → 소프트웨어 업데이트 |
| 디스크 여유 20GB 이상 | 릴리스 하나가 수백 MB이고 셋까지 남긴다. 로그는 14일만 남는다 | 다른 파일을 정리한다. 운영 폴더의 크기는 점검 결과에 나온다 |
| 서비스 포트가 이 컴퓨터 안에서만 듣는다 | 밖에서 닿는 길은 Tunnel 하나여야 한다 | 실행 스크립트가 `127.0.0.1`로 고정한다. "확인"이 나오면 스크립트를 고친 것이니 되돌린다 |

- 공유기에서 이 컴퓨터로 **포트를 넘기지 않는다**(포트 포워딩 · DMZ). Tunnel은 밖으로 나가는 연결만 쓴다.
- 유선 랜을 권한다. 공유기를 껐다 켜면 Tunnel은 저절로 다시 붙는다(3-2에서 확인한다).
- 재부팅 확인: 맥을 재부팅하고 로그인 화면에서 2분쯤 기다렸다가 로그인한 뒤 `deploy/status.sh`. "뜬 시각"이 로그인한 시각보다 앞이면 된다(§2의 6번). 전원을 뽑았다 꽂는 확인도 같은 방법으로 본다.

## 14. 밖에서 지켜보기 (감시)

맥미니가 꺼지면 맥미니 안의 감시는 알릴 수 없다. **밖의 감시 서비스**가 주기적으로 사이트를 부르고, 실패하면 휴대전화로 알린다. 계정은 사용자가 만든다. 도메인이 붙은 뒤(3-2)에 등록한다.

지켜볼 주소 둘

| 주소 | 무엇으로 판단 | 죽으면 |
|---|---|---|
| `https://<도메인>/` | 상태 200 | 사이트 전체가 안 열린다(§10의 1 ~ 4번) |
| `https://<도메인>/api/v1/health` | 상태 200이고 본문에 `"status":"ok"`가 있다(글자 확인) | 검사 · 리포트는 되고 상담만 안 된다 |

- 주기는 5분이면 된다. 한 번 실패로 알리지 말고 **다른 곳에서 다시 확인한 뒤** 알리는 설정을 켠다(집 회선은 가끔 잠깐 끊긴다).
- 일반 공개 전에 접근 제한(Cloudflare Access)을 걸어 두는 동안에는 감시 서비스도 막힌다. 그때는 제한을 푸는 날 등록하거나, `/api/v1/health` 하나만 공개로 빼는 예외를 둔다(§16 "접근 제한을 걸어 둔 동안". 그 경로에는 어떤 확인도 하지 않게 된다 — 이 주소는 상태 한 줄만 답한다).
- `/api/v1/health`는 모델 제공자까지 부르지 않는다(부를 때마다 한도를 쓴다). 상담이 실제로 되는지는 `deploy/usage.sh`의 제공자 실패로 본다.

후보(2026-12-27에 각 회사의 가격 · 약관 화면을 읽은 것. **가입할 때 다시 확인한다** — 무료 조건은 자주 바뀐다)

| 서비스 | 무료 조건 | 알림 | 본문 글자 확인 | 걸리는 점 |
|---|---|---|---|---|
| **UptimeRobot** (제안) | 50개 · 5분 주기 · 카드 없이 가입 | 이메일, 휴대전화 앱 알림 | 됨 | 약관에 상업적 이용도 된다고 적혀 있다. 무료 점검은 북미에서만 온다(실패하면 다른 곳에서 다시 본다) |
| HetrixTools | 15개 · 1분 주기 | 이메일, 텔레그램 · 디스코드 등 | 됨 | 90일마다 로그인해야 계정이 유지된다. 약관이 무료를 "시험용"이라고 부른다 |
| Better Stack | 10개 · 3분 주기 | 이메일, 슬랙 | 확인 못 함 | 무료는 "개인 용도"라고 적혀 있다. 수익이 생기면 맞지 않는다 |
| Pulsetic | 10개 · 5분 주기 | 이메일, 웹훅 하나 | 됨 | 휴대전화로 바로 오는 알림이 없다 |

- 맞지 않는 것: Cloudflare의 Health Checks는 유료 플랜부터다. Healthchecks.io는 서버가 먼저 신호를 보내는 방식이라 "사이트가 열리나"를 보지 못한다. Freshping은 무료 계정을 닫았다.
- 등록한 뒤 확인: `sudo deploy/setup.sh stop`으로 일부러 내려 **알림이 오는지**, 다시 올려(`sudo deploy/setup.sh services`) **풀렸다는 알림이 오는지** 본다. 사람이 적은 시간에 한다.

## 15. 원격 관리

두지 않는다. 서버가 집에 있으므로 직접 만진다.

- SSH · 화면 공유를 **밖으로 열지 않는다**(공유기에서 포트를 넘기지 않는다). 같은 집 네트워크 안에서 쓰는 것은 사용자의 선택이다(`deploy/host-check.sh`가 켜져 있으면 알려 준다).
- 집 밖에서 손봐야 할 일이 잦아지면 그때 사설망(예: Tailscale, WireGuard)을 따로 계획한다. 그 전까지는 "멈추면 감시 알림을 받고, 집에 가서 본다"가 운영 방식이다 — 검사 · 리포트까지 멈추는 시간을 줄이는 길은 3-6(캐시)이다.

## 16. Tunnel 연결 (3-2)

> 사이트 주소는 **`mindpersona.app`**(2027-01-02 구입, 네임서버는 Cloudflare). **2027-01-02에 아래 순서의 1 ~ 6 · 8 · 9번을 실제로 했다**(접근 제한 뒤에서 열려 있다. 결과와 남은 확인은 `docs/plan/stage3_plan.md` 3-2의 "연결 결과"). 7 · 11번과 10번의 일부가 남았다.
> 밖으로 여는 일이므로 **할 때마다 미리 확인받는다.** 계정 로그인 · 결제 정보 · `sudo`는 사용자가 직접 한다. 인증 파일(`*.json` · `cert.pem`)은 저장소 · 문서 · 채팅에 넣지 않는다.

### 어떻게 도는가

- Tunnel 프로그램(`cloudflared`)도 웹 · API처럼 **서비스 계정으로, 부팅할 때 뜨는 우리 서비스**(`local.ptype.tunnel`)로 돌린다. `cloudflared`가 스스로 깔아 주는 서비스(`sudo cloudflared service install`)는 관리자로 돌고 Homebrew 폴더의 실행 파일을 관리자 권한으로 실행하게 되어 쓰지 않는다.
- 실행: `/opt/ptype/bin/cloudflared tunnel --config /opt/ptype/tunnel/config.yml --no-autoupdate --metrics 127.0.0.1:20241 run` (복사본을 돌린다. 죽으면 다시 뜬다. 로그는 `/opt/ptype/logs/tunnel.log`)
- 경로 규칙은 `deploy/tunnel-config.sh` 한 곳에서 나온다(포트는 `deploy/config.sh`). 같은 주소에서 `/api/`로 시작하면 API(4311), 나머지는 웹(4310), 그 밖의 주소는 404다. 웹과 API 사이에 다른 프록시를 두지 않는다(중간 프록시가 답변을 묶는 것을 2-7에서 봤다).
- `deploy/setup.sh tunnel`은 **주소(DNS)를 건드리지 않는다.** Tunnel이 Cloudflare에 붙어 있어도 주소를 잇기 전에는 밖에서 닿지 않는다.

```
/opt/ptype/tunnel/
 ├ config.yml          경로 규칙 (deploy/tunnel-config.sh 의 출력). 관리자만 고치고 서비스 계정만 읽는다
 └ credentials.json    이 Tunnel 하나를 돌리는 인증 파일. 관리자만 고치고 서비스 계정만 읽는다
```

### 순서

먼저 §2(운영 등록)가 끝나 있어야 한다 — 웹 · API가 이 컴퓨터 안에서 200으로 답하는 상태.

| 순서 | 누가 | 명령 · 할 일 | 메모 |
|---|---|---|---|
| 1 | — | `brew install cloudflared` | **해 두었다**(2027-01-02, 2026.12.2). Homebrew로 깔면 저절로 업데이트되지 않는다(아래 "올리기") |
| 2 | 사용자 | `cloudflared tunnel login` | 브라우저에서 Cloudflare 계정으로 로그인하고 `mindpersona.app`을 고른다. **터미널의 명령이 기다리는 동안(8분쯤) 승인을 끝내야 한다.** Cloudflare 로그인을 거치면 승인 화면 대신 관리 화면으로 넘어가기도 한다 — 그때는 터미널에 찍힌 `…/argotunnel?…` 주소를 다시 연다. `~/.cloudflared/cert.pem`이 생긴다(Tunnel을 만들고 지우고 주소를 잇는 권한 — 돌리는 데는 필요 없다) |
| 3 | 사용자 | `cloudflared tunnel create mindpersona` | `~/.cloudflared/<id>.json`이 생긴다(이 Tunnel 하나를 돌리는 권한). 이름은 아무것이나 된다 |
| 4 | 사용자 | `sudo deploy/setup.sh tunnel mindpersona mindpersona.app ~/.cloudflared/<id>.json` | 설정 문법 확인(`ingress validate`) → 실행 파일 복사 → 인증 파일 · 설정을 `/opt/ptype/tunnel`에 → 서비스 등록. 문법 확인에서 걸리면 아무것도 바꾸지 않는다. 그다음 `deploy/status.sh`에서 `Tunnel /ready`가 200이면 Cloudflare에 붙은 것이다. **아직 밖에서는 닿지 않는다** |
| 5 | 사용자 | **접근 제한을 먼저 건다** — Cloudflare 화면 → Zero Trust(처음이면 팀 이름을 정하고 무료 플랜을 고른다. **무료여도 결제 정보를 넣어야 한다**) → Access → 새 애플리케이션 → Self-hosted → 공개 주소 `mindpersona.app`(경로는 비운다) → 정책 하나: 허용(Allow), 조건은 이메일 = 본인 이메일 | 정책이 없으면 모두 막힌다(기본이 거절). 로그인 방법은 기본이 Cloudflare 계정 로그인이고, 이메일로 받는 일회용 번호를 더할 수 있다. **마지막의 저장(Create)까지 누르고, 애플리케이션 목록에 보이는지 확인한 뒤 6번으로 간다** — 저장하지 않은 채 주소를 이으면 그대로 열린다(2027-01-02에 겪었다) |
| 6 | 사용자 (확인받고) | `cloudflared tunnel route dns mindpersona mindpersona.app` | **이 순간부터 밖에서 주소가 Tunnel을 가리킨다**(접근 제한 뒤에서). 반영은 1분 안쪽이었다. **이은 직후 밖에서 확인한다**: `curl -s -o /dev/null -w '%{http_code} %{redirect_url}' https://mindpersona.app/`이 302와 `…cloudflareaccess.com/…`이어야 한다. 200이면 접근 제한이 걸리지 않은 것이다 → 5번을 다시 보거나 `tunnel-stop` |
| 7 | 사용자 | `www.mindpersona.app` → 대표 주소로 넘기기: DNS에 `www` 기록(프록시 켬 — 값은 쓰이지 않는 자리 값)을 두고, Rules → Redirect Rules에서 요청 주소 `https://www.*` → 대상 `https://${1}`, 301, 쿼리 유지 | Tunnel 설정에는 `www`가 없다(그 밖의 주소는 404) — 넘기는 일은 Cloudflare가 먼저 한다 |
| 8 | 사용자 | Turnstile 위젯 만들기(주소 `mindpersona.app` — 하위 주소도 같이 받아 준다. 모드는 Managed) · 운영용 Workers AI 토큰 만들기(API Tokens의 Workers AI 틀) | 값은 채팅 · 문서에 적지 않는다(사이트 키는 공개 값이다). Turnstile 화면은 메뉴에서 찾기 어렵다 — `https://dash.cloudflare.com/?to=/:account/turnstile` |
| 9 | 사용자 | 운영 값 파일: `TURNSTILE_HOSTNAMES=mindpersona.app` · `TURNSTILE_SECRET_KEY` · `CLOUDFLARE_ACCOUNT_ID` · `CLOUDFLARE_API_TOKEN` · `API_CLIENT_IP_HEADER=cf-connecting-ip` → `deploy/restart.sh`. 빌드 값 파일: `NEXT_PUBLIC_TURNSTILE_SITE_KEY` · `SITE_URL=https://mindpersona.app` → `deploy/release.sh` | §5 · §11. `SITE_INDEXING`은 넣지 않는다(일반 공개를 승인받은 뒤에만) |
| 10 | 같이 | 확인: 휴대전화 데이터망에서 접근 제한 로그인 → 랜딩 · `/api/v1/health`, 봇 확인 → 상담 한 번, 스트리밍 재기, 방문자 주소가 회선별로 세지는지, 재부팅 뒤 Tunnel까지 저절로 붙는지 | `stage3_plan.md` 3-2의 기준 |
| 11 | 사용자 | `~/.cloudflared/<id>.json` 원본을 지운다(복사본이 운영 폴더에 있다). `cert.pem`은 Tunnel을 지우거나 주소를 다시 이을 때만 필요하다 — 안전한 곳에 두거나 지운다(필요하면 2번을 다시 하면 된다) | 집 폴더에 남겨 두면 이 계정으로 도는 프로그램이 읽을 수 있다 |

### 닫기 · 올리기 · 상태

| 하려는 일 | 명령 | 메모 |
|---|---|---|
| 밖에서 오는 길을 닫는다 | `sudo deploy/setup.sh tunnel-stop` | Tunnel 서비스만 내린다(설정 · 인증 파일 · 로그는 남는다). 밖에서는 Cloudflare 오류 1033이 보인다. 웹 · API는 이 컴퓨터 안에서 그대로 돈다 |
| 다시 연다 | `sudo deploy/setup.sh tunnel mindpersona mindpersona.app` | 인증 파일 경로는 두 번째부터 생략한다(있는 것을 쓴다) |
| `cloudflared` 올리기 | `brew upgrade cloudflared` → 위의 "다시 연다" 명령 | 복사본을 돌리므로 다시 실행해야 새 판이 돈다. 몇 초 끊긴다 |
| 붙어 있나 | `deploy/status.sh`의 `Tunnel /ready`(200) · `deploy/host-check.sh` | 로그: `/opt/ptype/logs/tunnel.log` |

- `sudo deploy/setup.sh stop`(웹 · API 내리기)은 Tunnel을 건드리지 않는다. 그때 밖에서는 502가 보인다.
- 주소 기록(DNS)은 `tunnel-stop`으로 지워지지 않는다. 지우려면 Cloudflare 화면의 DNS에서.

### 접근 제한을 걸어 둔 동안 알아 둘 것

- 로그인은 24시간 유지된다(기본). 끝난 뒤 열어 둔 화면에서 상담을 보내면 그 요청이 막혀 "연결이 잘 안 돼요"로 보인다 — 새로 고쳐 다시 로그인한다. 일반 공개 뒤에는 없는 일이다.
- 감시 서비스(§14)와 밖에서 부르는 점검도 막힌다. `/api/v1/health` 하나만 공개로 빼는 기능(공개 경로 예외)이 있다 — 감시를 등록할 때 쓴다.
- 접근 제한을 거친 스트리밍이 조각으로 오는지는 Cloudflare 문서에 문장이 없다. 2027-01-02에 로그인한 휴대전화에서는 한 글자씩 이어서 왔다(수치로는 아직 재지 않았다).
- 접근 제한은 Cloudflare에서 막는 것이다. 이 컴퓨터의 웹 · API는 `127.0.0.1`에서만 들으므로 Tunnel을 거치지 않고 닿는 길은 없다.

### 확인한 것

이 컴퓨터에서, 연결하지 않고 (2027-01-02)

- `deploy/tunnel-config.sh mindpersona mindpersona.app`의 출력을 `cloudflared 2026.12.2`가 받아들인다(`cloudflared tunnel --config <파일> ingress validate` → OK).
- 어느 규칙에 걸리나(`cloudflared tunnel --config <파일> ingress rule <주소>`): `/api/v1/health` → API 규칙, `/types/INFP` · `/apiary` · `/x/api/` → 웹 규칙, `www.` 주소와 남의 주소 → 404 규칙.
- 설정의 `tunnel:`에 이름을 적어도 인증 파일 안의 id로 뜬다(지어낸 인증 파일로 12초 띄워 시작 줄에 그 id가 찍히는 것을 봤다. 로그인 인증서 `cert.pem` 없이 — 11번의 근거다. 이때 Cloudflare로 연결을 시도했고, 지어낸 값이라 붙지 않는다).
- 서비스 등록 · 다시 실행 · 설정 오류일 때 그대로 두기 · 내리기 · 로그 옮기기 · 상태 보기는 저장소 밖 연습 폴더에서 **가짜 실행 파일로** 돌려 봤다(§7 "Tunnel 명령 연습").

실제로 연결하고 (2027-01-02)

- 4번: 진짜 `cloudflared`가 서비스 계정으로 떠서 연결 넷(QUIC)이 붙었다(`/ready` 200). Tunnel 폴더 `root:_ptype` 750, 복사본의 주인은 배포 계정.
- 6번 뒤: 로그인하지 않은 요청은 302로 Cloudflare 로그인 화면에 간다. 로그인한 휴대전화(데이터망)에서 랜딩 · 검사 · 결과 · 상담이 됐다.
- `tunnel.log`에는 시작할 때의 연결 줄뿐이고 요청마다의 줄은 찍히지 않았다(화면 여러 번 · 상담 6번 동안).
- 스트리밍: 로그인한 휴대전화에서 답변이 한 글자씩 이어서 나타났다(사용자 확인). Tunnel과 접근 제한을 거쳐도 묶이지 않는다.
- **아직**: 스트리밍을 수치로 재는 것(접근 제한 뒤라 재는 도구가 닿지 않는다), 재부팅 뒤 저절로 붙는지, `tunnel-stop`과 다시 열기를 운영에서 해 보는 것.

문서에서 (2026-12-27 · 2027-01-02)

- 설정 파일의 `path`는 정규식이고 앞뒤를 묶지 않는다(`/api`라고만 쓰면 `/x/api`도 맞는다 → `^/api/`로 쓴다). 경로는 잘라 내지 않고 그대로 넘긴다. 위에서부터 처음 맞는 규칙을 쓰고, 끝에 모두 받는 규칙이 꼭 있어야 한다.
- 설정 파일을 정해 준 자리에서 읽히는 명령은 `cloudflared tunnel --config <경로> run`이다(`--config` · `--no-autoupdate` · `--metrics`는 `tunnel`과 `run` 사이).
- **스트리밍**: Tunnel은 응답을 기본으로 모았다가 보내고, 원본이 `Content-Type: text/event-stream`으로 답하면 오는 대로 흘려보낸다고 적혀 있다(2026-12-27에 읽은 쪽. 2027-01-02에 읽은 네 쪽에는 이 문장이 없었다). 우리 상담 답변이 그 형식이다. 그래도 2-7의 잣대로 잰다.
- 임시 Tunnel(Quick Tunnel)은 SSE를 지원하지 않는다 — 시험용으로 쓰지 않는다.
- 연결 방식은 `auto`가 기본이다(QUIC, 안 되면 HTTP/2). 밖으로 나가는 포트는 7844(TCP · UDP) — 공유기에서 **들어오는** 포트를 열 일은 없다.
- 상태 주소의 `/ready`가 200이면 Cloudflare에 붙어 있는 것이다. 우리는 포트를 20241로 정해 준다(`deploy/config.sh`).
- 스스로 업데이트하는 기능은 패키지 관리자로 깐 것에는 없다. 그래도 `--no-autoupdate`를 적어 둔다.
- `cloudflared` 2027-01-25 이후 판부터 경로를 견주기 전에 주소를 다듬는 것이 기본이 된다. Access 확인이 걸린 규칙이 없는 설정은 영향이 없다고 적혀 있다.
- 접근 제한(Access): 무료 플랜도 시작할 때 결제 정보를 넣는다(청구되지 않는다고 적혀 있다). 애플리케이션은 기본이 거절이고, 허용 정책의 조건으로 이메일을 쓸 수 있다. 로그인은 보호하는 주소의 쿠키(`CF_Authorization`)로 유지되고 기본 24시간이다. 경로 하나를 공개로 빼는 예외는 그 경로에 **어떤 확인도 하지 않는다**(더 넓은 규칙으로 넘어가지 않는다). 스트리밍에 관한 문장은 없다.
- 봇 확인(Turnstile): 위젯에 주소를 넣으면 그 하위 주소도 같이 받아 준다. 확인 응답에 `hostname`이 있다(우리 API가 `TURNSTILE_HOSTNAMES`와 견준다).
- `.app` 주소는 브라우저가 HTTPS로만 연다(주소 끝 `.app` 전체가 브라우저에 미리 들어 있는 HTTPS 전용 목록에 있다 — 등록 기관 Google Registry의 안내, 2027-01-02 확인). Cloudflare 화면의 HSTS는 HTTPS가 되는 것을 본 뒤에 맞춘다(끄면 그 기간 동안 사이트가 안 열린다는 경고가 있다).

### 정할 것 (사용자)

| 무엇 | 지금 준비해 둔 것 | 다른 길 |
|---|---|---|
| Tunnel 규칙을 어디에 두나(P4) | **설정 파일**(저장소의 `deploy/tunnel-config.sh`가 만든다 — 규칙이 검토할 수 있는 글로 남는다) | Cloudflare 화면에서 규칙을 두는 방식. 2026-12-27에 읽은 쪽은 설정 파일 방식을 "개발 · 시험 · 옛 구성용"이라고 적었다(2027-01-02에 읽은 쪽에는 그런 문장도, 없앤다는 예고도 없다). 화면 방식으로 바꾸면 3 · 4번이 "화면에서 Tunnel과 규칙 둘을 만들고, 받은 토큰으로 서비스를 돌린다"로 바뀐다(`setup.sh tunnel`을 고쳐야 한다) |
| Tunnel을 어느 계정으로 돌리나 | **서비스 계정**(`local.ptype.tunnel`) | `sudo cloudflared service install`(관리자로 돈다. 이 문서의 상태 · 내리기 명령이 맞지 않게 된다) |
| 접근 제한 방법(P5) | Cloudflare Access(결제 정보 입력 필요) | 검색 제외 + 알려 주지 않은 주소. 스트리밍이 Access를 거쳐 묶여서 오면 이쪽으로 |
