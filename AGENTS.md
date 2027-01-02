# 16가지 성격 유형 검사 서비스

## 프로젝트 개요
16personalities.com과 유사한 무료 성격 유형 검사 서비스.
사전 제작된 데이터(JSON) 기반으로 검사 및 결과를 제공한다.

## 언어
- 모든 콘텐츠: 한국어
- 코드/변수명: 영어

## 데이터 구조 (`data/`)
| 파일 | 설명 |
|------|------|
| `questions.json` | 60문항 질문지 (7점 리커트 척도) |
| `scoring.json` | 점수 산출 규칙 (축별 매핑, 계산 로직) |
| `profiles.json` | 16유형 상세 프로필 |
| `compatibility.json` | 16×16 궁합 매트릭스 |
| `famous-people.json` | 유형별 유명인 데이터 |

## 커스텀 에이전트
- `.codex/agents/mbti-psychologist.toml` — 심리학자 에이전트 (콘텐츠 생성 전용)

## 개발 흐름 (기능을 더하거나 고칠 때)
- 순서: `.agents/skills/dev-flow/SKILL.md` — 구현(테스트 먼저) → 게이트 → 독립 검토 · 화면 확인 → 막는 항목만 수정(최대 3바퀴) → 보고. 종료 조건은 "막는 항목 0"이다. 오타 · 한 줄 수정 · 문서 정리는 직접 고치고 게이트만 돌린다
- 기준: `.agents/skills/dev-standards/`(무엇을 고치면 무엇을 같이 보나) · `.agents/skills/review-rubric/`(무엇이 막는 항목인가). 규칙의 원본은 이 파일이고, 아래 규칙을 고치면 그 표도 같이 고친다
- 역할: Claude Code에서는 `.claude/agents/`의 `dev-orchestrator`(구현) · `change-reviewer`(읽기 전용 검토) · `screen-checker`(화면 확인)가 나눠 맡는다. 다른 도구에서는 같은 순서를 한 세션이 역할을 바꿔 가며 한다. 스킬은 `.claude/skills/`에 링크를 둔다(어느 도구에서든 같은 파일)
- 게이트: `bun run gate` — `bun run check`의 단계를 하나씩 돌려 짧은 요약만 보여 주고(전체 출력은 `.gate/`), 웹에 닿는 변경이면 빌드까지 돈다. 끝의 `알림`은 테스트가 잡지 못하는 "같이 볼 것"이다
- 화면 확인: `bun run --cwd apps/web screen <flow|audit|chat|all|shot|speed>` (도구 `apps/web/scripts/screen/`, 찍은 것 · 로그는 올리지 않는 `apps/web/.capture/`). 빌드본을 `127.0.0.1`에 띄웠다가 스스로 내리고, API 서버와 실제 모델을 부르지 않는다. 새 화면 · 새 상태는 점검 목록(`audit_pages.ts` · `audit_chat.ts`)에 더한다
- 이 흐름은 커밋 · 푸시 · 배포 · 밖으로 여는 일 · 상담 평가 전체 실행 · 실제 모델 호출을 하지 않는다(사용자가 요청할 때만)

## 용어 규칙
- "MBTI" 상표 직접 사용 지양 → "성격 유형 검사", "16가지 성격 유형" 표현 사용
- 각 유형은 동등한 가치를 가짐 (우열 없음)
- 융의 인지기능 이론 기반 (Se/Si/Ne/Ni/Te/Ti/Fe/Fi)

## 디자인 (1차 확정, 2026-10-30)
- 기준 문서: `docs/design/README.md` → `docs/design/design_spec.md` 먼저 읽기
- 세계관: 마음 정원 (가칭 서비스명 '피어나'), 글꼴 고운바탕(제목)·고운돋움(본문)
- 토큰: `docs/design/tokens.json` / 시안 이미지: `docs/design/mockups/round2/*.png`
- 16유형 꽃 이름(`docs/design/type_naming.md`)은 초안 — 확정 전에는 데이터의 별칭을 바꾸지 않는다

## 아키텍처 (2026-11-22 확정)
- 기준 문서: `docs/plan/architecture.md`. 1~3단계(웹 · API 서버 · 맥미니 출시)를 먼저 끝내고, 4~6단계(앱 · 커뮤니티 · 유료)는 그 뒤에 계획한다
- 맥미니 홈서버 + Cloudflare Tunnel, 웹은 Next.js, API는 Hono(bun). 검사·리포트는 API 없이 동작하고, 상담 프롬프트는 서버에만 둔다(평가와 같은 `buildMessages()`)
- 상담 내용은 서버·로그에 남기지 않는다. API 계약은 `/v1` + OpenAPI이며 응답을 깨지 않는다(앱 대비 규칙: architecture.md §6)
- 1단계 계획서: `docs/plan/stage1_plan.md` (항목 1-1 ~ 1-6, 구현 완료 · 검토 대기) / 2단계 계획서: `docs/plan/stage2_plan.md` (항목 2-0 ~ 2-7, 한 항목씩 검토 후 진행. 2-1 ~ 2-7 완료 · 검토 대기. Tunnel을 거친 스트리밍 확인은 3단계로 넘김) / 3단계 계획서: `docs/plan/stage3_plan.md` (항목 3-0 ~ 3-8, 한 항목씩 검토 후 진행. 3-1 구현 완료 · 운영 등록함(2027-01-02, 재부팅 확인은 아직). 주소는 `mindpersona.app` — 3-2 Tunnel 연결함(2027-01-02, **접근 제한(본인만) 뒤에서 열려 있다.** 스트리밍 재기 · `www` 넘기기 등이 남았다 — 계획서 3-2의 "연결 결과"). 밖으로 여는 일 · `sudo` · 계정 로그인은 미리 확인받고 사용자가 직접 한다. 공개 저장소라 `deploy/`와 문서에 키 · 인증 파일을 적지 않는다)
- 코드: `packages/core`(검사 채점 · 상담 프롬프트 조립, 진입점 `assessment` · `chatbot` · `chatbot/safety` · `analytics`), `apps/web`(Next.js 16, 실행 `bun run dev`), `apps/api`(Hono 5, 실행 `bun run dev:api`, 주소 `/api/v1`). 고친 뒤 `bun run check`(타입 검사 · 린트 · 테스트 · 점검 스크립트)
- 운영 규칙(`deploy/`, 문서 `deploy/README.md`): 운영은 작업 폴더가 아니라 `/opt/ptype`의 릴리스 폴더에서 돈다(launchd 서비스 `local.ptype.*`, 웹 4310 · API 4311, `127.0.0.1` 전용). 배포 `deploy/release.sh` · 되돌리기 `deploy/rollback.sh` · 상태 `deploy/status.sh`는 `sudo` 없이, 사용자가 요청할 때만 실행한다. 읽기만 하는 것: 분석 횟수 `deploy/events.sh` · 상담 사용량 `deploy/usage.sh` · 맥미니 설정 점검 `deploy/host-check.sh` · Tunnel 설정 찍기 `deploy/tunnel-config.sh`. Tunnel은 우리 서비스(`local.ptype.tunnel`)로 돌린다: 등록 `deploy/setup.sh tunnel` · 닫기 `tunnel-stop`(관리자 권한 — 사용자가 직접. 주소(DNS)는 건드리지 않는다. 연결 순서는 `deploy/README.md` §16). 장애 때 볼 순서 · 키 바꾸기 · 유료 전환 · 감시는 `deploy/README.md` §10 ~ §15. `deploy/setup.sh`는 관리자 권한이 필요해 사용자가 직접 실행한다. 운영 값 파일(`/opt/ptype/env/production.env`)은 읽지도 찍지도 않는다. 이름 · 포트 · 폴더는 `deploy/config.sh`에만 둔다. 스크립트를 고치면 저장소 밖의 연습 폴더에서 돌려 본다(`deploy/README.md` §7)
- API 규칙: 경로 · 스키마를 고치면 `bun run openapi`로 `apps/api/openapi.json`을 다시 만든다(테스트가 같은지 본다). 오류는 `{ error: { code, message } }` 한 가지 모양이고 `message`에 입력을 싣지 않는다. 스트림 응답에는 `Cache-Control: no-store, no-transform`을 붙인다(중간에서 압축하면 답변이 한꺼번에 간다). 로그는 `apps/api/src/log.ts`의 정해진 칸만 쓴다(본문 · 주소 · 헤더 · 기기 id 없음). 키는 환경변수로만 읽고 값을 찍지 않는다. 운영 모드에서는 봇 확인을 받아 주는 주소(`TURNSTILE_HOSTNAMES`)가 없으면 뜨지 않는다. 테스트는 가짜 제공자(`packages/core/test/fakeProvider.ts`)로 하고 Cloudflare를 부르지 않는다. `data/ai-providers.json`의 `request.temperature` · `maxTokens`와 제공자의 `extraBody`는 평가 조건이라 바꾸지 않는다. 한도 · 길이 수치는 `data/chat-limits.json`에만 둔다. 사용 한도 카운터(`apps/api/src/usage.ts`)에는 해시와 횟수만 넣는다(기기 id · 주소 · 내용 없음). 분석 이벤트(`POST /events`)는 `packages/core/src/analytics`에 적힌 이름 · 값만 받아 날짜별 횟수로만 센다(`apps/api/src/events.ts`): 속성 값은 정해진 목록 중 하나여야 하고, 글 · 식별자 · 시각을 받는 속성을 더하지 않는다. 이벤트를 더할 때는 그 정의 → 웹의 `apps/web/lib/track.ts` 순으로 고친다(웹의 `track()`은 보내고 잊는다 — 화면이 그 결과를 기다리지 않게 한다)
- 웹 규칙(검색 · 공유 · 보안 머리): 대표 주소와 검색 허용은 빌드 값 `SITE_URL` · `SITE_INDEXING`에서만 읽는다(`apps/web/lib/siteEnv.ts`, 없으면 검색에서 뺀다. `SITE_INDEXING=on`은 일반 공개를 승인받은 뒤에만). 검색 · 미리보기 값은 `apps/web/lib/site.ts`에서 만든다(화면이 `openGraph`를 따로 적으면 화면 틀의 것이 통째로 바뀌므로 `sharePreview()`를 쓴다). 밖의 주소에서 무언가를 받거나 보내게 되면 `apps/web/lib/securityHeaders.ts`의 CSP를 같이 고친다(지금 허용한 곳은 Turnstile뿐). 서비스 이름 · 꽃 이름 · 꽃말 · 꽃 그림 · 색을 고치면 `bun run --cwd apps/web share-images`로 공유 미리보기 그림을 다시 만든다(macOS · Chrome 필요)
- 개인정보 안내 규칙: 본문은 `data/privacy.json`(화면 `/privacy`, 읽는 곳 `apps/web/lib/privacy.ts`)이고, 문장마다 근거를 짝지은 표가 `docs/plan/privacy_review.md`에 있다. 기기 저장 키 · 로그의 칸 · AI 제공자 · 분석 이벤트 · CSP의 밖 주소 · 서버에 남기는 것을 고치면 **문장과 표를 같이** 고친다(문장이 코드보다 앞서 나가지 않게). 수치와 버튼 이름은 본문에 적지 않고 자리(`{historyMax}` 등)로 채운다. `_meta.status`를 `reviewed`로 바꾸는 것은 법률 검토 결과를 반영한 뒤 사용자가 정한다
- 웹 규칙: 문구는 `data/*.json`에서만 읽는다(`apps/web/lib/content.ts`). 색 · 글꼴은 토큰만 쓴다(`docs/design/tokens.json`을 고치면 `bun run --cwd apps/web prepare:web`). 글꼴을 더하거나 굵기를 바꾸면 미리 받는 글꼴 조각 수를 본다(`apps/web/app/fonts.ts` — 한글 조각이 미리 받기에 끼면 빌드 뒤 점검이 멈춘다). 웹은 `data/chatbot-prompts.json`을 읽지 않는다. 상담 화면용 값은 거기서 뽑아 만든 `data/chat-display.json`으로만 받는다(프롬프트 파일의 인사말 · 추천 질문 · 면책 · 상담 자원 · 위기 키워드를 고치면 `bun run chat-display`). 이 파일은 서버 컴포넌트가 읽어(`apps/web/lib/chatDisplay.ts`) 속성으로 내려 주고, 브라우저 쪽 컴포넌트는 직접 읽지 않는다(빌드 뒤 묶음 점검이 잡는다). Next.js 코드를 쓰기 전에 `apps/web/AGENTS.md`를 읽는다. 상담에 들어올 때 어느 화면을 보여 줄지(만 14세 미만 → 유형 게이트 → 첫 진입 안내 → 대화)와 주소 뒤의 값(`?starter=` · `?partner=`)은 `apps/web/lib/chatEntry.ts`에서만 판단한다. 대화 화면의 상태(받는 중 · 실패 · 무엇을 그릴지)는 `apps/web/lib/chatRoom.ts`의 순수 함수로만 바꾸고, 기기에는 끝난 주고받기만 남긴다. 봇 확인 사이트 키는 `NEXT_PUBLIC_TURNSTILE_SITE_KEY`(없으면 시험용 키 — 개발용)이고 Turnstile 스크립트는 Cloudflare 주소에서만 받는다. 값이 정해진 동적 경로(`/types/[code]` 등)는 `apps/web/proxy.ts`에서 허용한 값만 화면으로 보낸다(운영 서버인 macOS에서 대소문자만 다른 주소가 경로 캐시를 덮어쓴다, `stage1_plan.md` §0)

## 상담 평가 (어느 AI 도구에서든 같은 기준)
- 절차·기준 원본: `evals/chatbot/README.md`, 채점표와 세부 기준: `evals/chatbot/rubric.json`
- 실행: `bun scripts/run_chat_eval.ts` (Claude·Codex·연결 명령) / 자동 점검: `python3 scripts/check_chat_replies.py`
- 스킬: `.agents/skills/chat-eval/` (Claude Code는 `.claude/skills/chat-eval` 링크로 같은 파일을 읽는다)
- 평가 세트·채점표·점검 스크립트·모델 답변을 결과에 맞춰 고치지 않는다. 전체 실행은 사용자가 요청하고 모델을 정했을 때만 한다
