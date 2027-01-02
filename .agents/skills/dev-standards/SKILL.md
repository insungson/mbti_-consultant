---
name: dev-standards
description: 이 프로젝트의 작업 기준. 어느 경로를 고치면 무엇을 먼저 읽고, 무엇을 같이 고치고, 무엇으로 확인하는지의 표. 코드 · 데이터 · 배포 스크립트를 고치기 전과 고친 것을 검토할 때 읽는다.
---

# 작업 기준 (무엇을 고치면 무엇을 같이 보나)

규칙의 원본은 저장소 루트의 `CLAUDE.md`(다른 도구에서는 같은 내용의 `AGENTS.md`)다. 여기에는 규칙을 옮겨 적지 않고, **바뀐 경로에서 출발해 그 규칙을 찾아가는 길**만 둔다. 표와 `CLAUDE.md`가 어긋나면 `CLAUDE.md`가 맞다 — 그때는 이 표를 고친다.

## 어디서나

- 고치기 전: 닿는 영역을 아래 표에서 찾아 "먼저 읽을 것"을 읽는다.
- 고친 뒤: 저장소 루트에서 `bun run gate`. 요약(40줄 이내)만 읽고, 실패한 단계의 전체 출력은 `.gate/<단계>.log`에서 필요한 부분만 본다. 게이트는 `bun run check`와 같은 단계에, 웹에 닿는 변경이면 빌드(묶음 · 글꼴 점검 포함)를 더해 돈다. `bun`이 PATH에 없으면 `~/.bun/bin`을 PATH에 더한다.
- 게이트 끝의 `알림` 줄은 테스트가 잡아 주지 못하는 "같이 볼 것"이다. 막지는 않지만 하나씩 답한다(했다 · 해당 없다와 그 까닭).
- 문구는 한국어, 코드 · 변수 이름은 영어. "MBTI"라는 말은 쓰지 않는다. 유형에 우열을 두는 표현을 쓰지 않는다.
- 저장소는 공개다. 키 · 인증 파일 · 개인 폴더 경로 · 운영 값을 코드 · 문서 · 스킬 · 에이전트 파일에 적지 않는다.

## 테스트

- 러너는 `bun:test`. 자리는 `packages/core/test/` · `apps/api/test/` · `apps/web/test/` · `scripts/*.test.ts`.
- 판단은 순수 함수로 빼서 테스트한다(본보기: `apps/web/lib/chatEntry.ts` · `chatRoom.ts`, `scripts/gate.ts`). 화면 컴포넌트를 직접 그리는 테스트는 두지 않는다 — 화면은 아래 "화면 확인"으로 본다.
- API 테스트는 가짜 제공자(`packages/core/test/fakeProvider.ts`)로 하고 바깥 서비스를 부르지 않는다.
- 새 테스트는 **구현 전에 먼저 돌려 실패하는 것을 본다**. 처음부터 통과하는 테스트는 그 변경을 지키지 못한다.
- 검사를 통과시키려고 기존 테스트 · 점검 스크립트 · 평가 세트 · 한도 수치를 고치지 않는다. 동작을 일부러 바꿔 기존 테스트가 틀려졌을 때만 고치고, 그 까닭을 보고에 적는다.

## 영역별 표

| 바뀌는 곳 | 먼저 읽을 것 | 같이 고칠 것 | 확인 |
|---|---|---|---|
| `apps/web/app/**` · `components/**` · `proxy.ts` · `next.config.ts` (Next.js 코드) | `apps/web/AGENTS.md`와 거기서 가리키는 Next 문서, `CLAUDE.md`의 "웹 규칙" | 새 화면 · 새 상태는 `apps/web/scripts/screen/audit_pages.ts`(대화방은 `audit_chat.ts`)의 방문 목록에 더한다. 값이 정해진 동적 경로는 `proxy.ts`의 허용 값 | 게이트(빌드 포함) + 화면 확인 |
| 화면 문구 | `apps/web/lib/content.ts` | 문구는 `data/*.json`에만 둔다(화면 코드에 직접 적지 않는다) | `apps/web/test/content.test.ts`, 리포트 문구는 게이트의 문구 점검 |
| 색 · 글꼴 · 간격 | `docs/design/design_spec.md` · `tokens.json` | 토큰을 고치면 `bun run --cwd apps/web prepare:web`. 글꼴을 더하거나 굵기를 바꾸면 미리 받는 글꼴 조각 수(`apps/web/app/fonts.ts`) | 게이트의 빌드(조각 수가 넘으면 멈춘다) + 화면 확인 |
| 서비스 이름 · 꽃 이름 · 꽃말 · 꽃 그림 · 색 | `docs/design/type_naming.md`(꽃 이름은 초안 — 데이터의 별칭은 바꾸지 않는다) | `bun run --cwd apps/web share-images`(macOS · Chrome) | 다시 만든 그림을 열어 본다 |
| 검색 · 공유 미리보기 · 보안 머리 | `CLAUDE.md`의 "웹 규칙(검색 · 공유 · 보안 머리)" | 밖의 주소가 생기면 `apps/web/lib/securityHeaders.ts`의 CSP. 미리보기 값은 `lib/site.ts`의 `sharePreview()` | `apps/web/test/site.test.ts` + 화면 확인(CSP에 막힌 것이 있으면 실패한다) |
| 상담 화면(진입 · 대화) | `apps/web/lib/chatEntry.ts` · `chatRoom.ts` | 진입 판단은 `chatEntry.ts`, 대화 상태는 `chatRoom.ts`의 순수 함수에서만. 기기에는 끝난 주고받기만 남긴다 | 그 둘의 테스트 + `bun run --cwd apps/web screen chat` |
| 상담 프롬프트 파일(`data/chatbot-prompts.json`) | `evals/chatbot/README.md` | `bun run chat-display`. 웹은 이 파일을 직접 읽지 않는다 | 게이트. 프롬프트 내용을 바꿨으면 상담 평가(`chat-eval` 스킬)가 필요하다고 보고한다 — 전체 실행은 사용자가 정한다 |
| `apps/api/src/routes/**` · 스키마 | `CLAUDE.md`의 "API 규칙", `docs/plan/architecture.md` §6 | `bun run openapi`. 오류 모양 · 스트림 머리 · 응답을 깨지 않는 규칙 | 게이트(테스트가 `openapi.json`이 같은지 본다) |
| 로그 · 사용 한도 · 분석 이벤트 (`apps/api/src/log.ts` · `usage.ts` · `events.ts`, `packages/core/src/analytics`) | `CLAUDE.md`의 "API 규칙" · "개인정보 안내 규칙" | 분석 이벤트는 정의 → `apps/web/lib/track.ts` 순. 남기는 것이 달라지면 `data/privacy.json`과 `docs/plan/privacy_review.md`의 표를 **같이** | 게이트 + 알림에 답하기 |
| 기기 저장 키 · AI 제공자 · CSP의 밖 주소 | "개인정보 안내 규칙" | `data/privacy.json` + `docs/plan/privacy_review.md`(문장이 코드보다 앞서 나가지 않게) | `apps/web/test/privacy.test.ts` |
| 한도 · 평가 조건 (`data/chat-limits.json`, `data/ai-providers.json`의 `request` · `extraBody`) | — | 사용자가 요청했을 때만 고친다 | 게이트의 알림 |
| `packages/core/**` | 진입점(`assessment` · `chatbot` · `chatbot/safety` · `sse` · `analytics`) | 웹과 API가 같이 쓴다 — 양쪽 테스트를 본다 | 게이트(빌드 포함) |
| `data/*.json` 콘텐츠(문항 · 프로필 · 궁합 · 유명인) | `CLAUDE.md`의 "용어 규칙" | 새로 쓰는 콘텐츠는 `mbti-psychologist` 에이전트에게 맡긴다 | 게이트의 문구 점검 |
| `deploy/**` | `deploy/README.md` | 이름 · 포트 · 폴더는 `deploy/config.sh`에만. 스크립트를 고치면 저장소 밖 연습 폴더에서 돌려 본다 | `scripts/deploy.test.ts`(게이트의 테스트 단계) + 연습 |
| `CLAUDE.md` · `AGENTS.md` | — | 두 파일에 같은 글을 넣는다(콘텐츠 에이전트 경로 한 줄만 다르다) | 게이트의 `docs-pair` |
| 평가 세트 · 채점표 · 점검 스크립트 (`evals/chatbot/**`, `scripts/check_*.py`) | `evals/chatbot/README.md` | 결과에 맞춰 고치지 않는다 | 게이트의 알림 |

## 화면 확인

`apps/web`에서 `bun run screen <무엇>` — 빌드본을 `127.0.0.1`에 띄워 머리 없는 Chrome으로 눌러 보고, 끝나면 띄운 것을 내린다. API 서버와 실제 모델은 부르지 않는다.

| 명령 | 보는 것 |
|---|---|
| `screen flow` | 검사 60문항 → 리포트 → 유형 · 상담 허브. API 없이 끝까지 가는지 |
| `screen audit` | 대화방 밖의 모든 화면 · 네 가지 너비: 글자 대비 · 누르는 영역 · 이름 · 가로 넘침 · h1. 잣대 자가 시험 포함 |
| `screen chat` | 상담 화면: 한도 · 오류 · 입력 길이 · 봇 확인 실패 · API 꺼짐 + 대화방 점검 |
| `screen all` | 위의 셋 |
| `screen shot <주소…> [--width 390,1280] [--device result\|empty\|under14]` | 고른 화면을 찍어(`apps/web/.capture/shots/`) 눈으로 본다 |
| `screen speed` | 화면별 받는 크기 · 그리는 시각(재기만 한다) |

- 포트가 이미 쓰이고 있으면 멈춘다 — 다른 서버를 내리지 않는다.
- 실제 모델과 주고받는 확인(`flow_chat.ts real`)은 사용자의 사용 한도를 쓴다. 사용자가 요청했을 때만 돌린다.

## 하지 않는 것 (요청이 있어도 먼저 확인받는다)

커밋 · 푸시 · 브랜치 합치기, 배포(`deploy/release.sh` · `rollback.sh`), 밖으로 여는 일(Tunnel · DNS · 검색 등록 · `SITE_INDEXING=on`), `sudo`와 계정 로그인, 운영 값 파일 읽기, 상담 평가 전체 실행, 꽃 이름을 데이터의 별칭으로 확정하기, 개인정보 안내의 `_meta.status` 바꾸기.
