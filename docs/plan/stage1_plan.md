# 1단계 계획서 — 웹 검사 · 리포트 (stage1_plan)

> 상태: **진행 중 — 1-1 · 1-2 완료, 1-3 랜딩 구현(시안 검토 대기), 다음은 1-4 검사** · 작성일: 2026-12-25 (같은 날 사용자 검토 · 1-1 진행)
> 근거 문서: `docs/plan/architecture.md`(§1 단계, §3 원칙, §4 저장소 구조, §5 완료 기준), `docs/plan/user_flow_spec.md`(§3~§7 화면 · 채점, §11 저장, §14 화면 작업 방식), `docs/design/design_spec.md`(§3~§7), `docs/plan/report_spec.md`(리포트 섹션)
> 범위: 모노레포 뼈대부터 검사 · 리포트 화면까지. **상담 화면과 API는 2단계, 배포는 3단계다.**

---

## 0. 결정 기록

| 날짜 | 결정 | 이유 |
|---|---|---|
| 2026-12-25 | 1단계를 **여섯 항목(1-1 ~ 1-6)**으로 나누고, 한 항목씩 검토한 뒤 진행한다 | `architecture.md` §1 "각 단계는 한 항목씩 계획서를 만들고, 검토한 뒤 진행한다" |
| 2026-12-25 | 꽃 이름은 **화면에만 표시한다.** 표시용 파일(`data/flowers.json`, 초안 표시)을 따로 두고 `data/profiles.json`의 `nickname`과 상담 프롬프트는 그대로 둔다 | 사용자 결정. 별칭을 바꾸면 프롬프트의 `{nickname}`이 달라져 상담 재평가가 필요하다. 꽃 이름은 아직 초안이다(`docs/design/type_naming.md` §4) |
| 2026-12-25 | `packages/core`의 진입점을 **셋으로 나눈다**: `assessment`(브라우저 가능) · `chatbot`(서버 전용) · `chatbot/safety`(순수) | `lib/chatbot/index.ts`가 `node:fs`를 쓴다. 한 진입점으로 묶으면 웹 묶음에 서버 코드가 딸려 온다. `detectCrisis`는 2단계에 브라우저에서도 쓴다(`user_flow_spec.md` §10.5) |
| 2026-12-25 | 상담 CTA는 1단계에서 **`/chat` 자리 표시 화면**("준비 중")으로 잇는다 | 리포트 섹션 구성을 2단계에 다시 고치지 않기 위해. 출시는 3단계라 사용자에게 노출되지 않는다 |
| 2026-12-25 | 분석 이벤트는 **빈 `track()` 호출 자리만** 둔다 | 분석 도구가 정해지지 않았다(`chatbot_eval_plan.md` §5). 3단계에 도구만 꽂는다 |
| 2026-12-25 | (1-1) 패키지 이름은 **`@repo/core`**. 서비스명을 넣지 않는다 | 서비스명 '피어나'가 가칭이라 바뀔 수 있다 |
| 2026-12-25 | (1-1) 평가 스크립트는 `packages/core`를 **상대 경로**로 읽는다 | `bun install` 없이도, `npx tsx`로도 돌아가던 기존 동작을 유지한다 |
| 2026-12-25 | (1-1) 골든 케이스의 기대값은 구현과 **따로 계산**해 둔다 | 구현 결과를 그대로 기준으로 삼으면 틀린 구현도 통과한다. 규칙: `packages/core/test/golden/README.md` |
| 2026-12-25 | (1-1) 도구 버전: bun 1.5.0 · TypeScript 5.9.3(strict) | TypeScript 7이 나와 있으나, 1-2에서 Next.js가 요구하는 버전을 확인한 뒤 정한다 |
| 2026-12-25 | (1-2) 웹 버전: **Next.js 16.5.3 · React 19.3.1 · Tailwind CSS 4.3.3**, TypeScript는 5.x 유지 | `create-next-app` 16.5.3이 만든 기본 구성 그대로(Turbopack, Cache Components, `@tailwindcss/turbopack`). 기본 구성이 TypeScript `^5`를 쓴다 |
| 2026-12-25 | (1-2) `app/tokens.css`는 `tokens.json`에서 **만들어서 커밋**하고, 테스트로 둘이 같은지 본다 | 토큰 원본은 한 곳으로 두되, 빌드 전에 숨은 단계가 없어도 화면이 뜨게 한다 |
| 2026-12-25 | (1-2) Tailwind 기본 색 · 글꼴을 **지우고 토큰만** 쓴다 | 토큰에 없는 색이 화면에 섞이지 않게 한다 |
| 2026-12-25 | (1-2) 웹은 **`data/chatbot-prompts.json`을 읽지 않는다** | 상담 프롬프트는 서버에만 둔다(`architecture.md` §3 원칙 3). 랜딩의 상담사 카드에 쓸 이름 · 라벨은 1-3에서 따로 정한다(§6) |
| 2026-12-25 | (1-2) Next.js의 익명 사용 통계 전송을 **끈다**(`NEXT_TELEMETRY_DISABLED=1`) | 프로젝트 정보를 밖으로 보내지 않는다 |
| 2026-12-25 | (1-2) 서비스명은 `flow-copy.json`의 `brand.name` 한 곳에 둔다 | 가칭이라 바뀔 수 있다 |
| 2026-12-25 | (1-3) 상담사 이름 · 라벨은 **화면용 파일 `data/counselors.json`**에 따로 둔다. 원본(`chatbot-prompts.json`)과 같은지는 테스트로 확인한다 | 웹은 상담 프롬프트 파일을 읽지 않는다. 리포트의 상담 CTA(1-5)에서도 쓴다 |
| 2026-12-25 | (1-3) 랜딩은 진행 기록을 **읽기만 하고 지우지 않는다.** 문항 버전이 다른 기록은 없는 것으로 보고, 지우는 일과 안내는 검사 화면(1-4)이 한다 | 랜딩이 먼저 지우면 "검사가 조금 바뀌어서 처음부터 시작해요" 안내를 띄울 수 없다(`user_flow_spec.md` §5.3) |
| 2026-12-25 | (1-3) 서버가 그리는 랜딩은 항상 '처음' 상태다. 기기 저장 값은 브라우저에서 읽은 뒤 화면이 바뀐다 | 모든 경로를 정적으로 만든다(`architecture.md` §3 원칙 1). 다시 온 사용자는 첫 순간 '처음' 화면이 잠깐 보일 수 있다 |
| 2026-12-25 | (1-3) 시안은 기존 캔버스 '세계관 시안 1차'에 **'3라운드 · 화면 구현' 페이지**로 올린다. 마크업 · 이미지는 `docs/design/mockups/round3/` | `design_spec.md` §7 "큰 판단이 필요하면 캔버스에 3라운드로 올린다" |

---

## 1. 범위

**포함**
- 모노레포 뼈대(bun workspaces), `packages/core`, 채점 골든 케이스
- 웹 뼈대와 디자인 기반(토큰 · 글꼴 · 공통 부품 · 기기 저장)
- 화면: 랜딩 `/`, 검사 `/test`, 리포트 `/result`, 유형 목록 `/types`, 공개 유형 페이지 `/types/[code]`

**제외**
- 상담 화면(`/chat`, `/chat/[personaId]`)과 API 서버 → 2단계
- 배포 · 도메인 · 분석 도구 · `/privacy` 본문 → 3단계
- 9:16 공유 카드 이미지(`user_flow_spec.md` §15, 중기)
- 데이터 별칭 교체(`type_naming.md` §5), 일본어판, A/T

---

## 2. 항목

각 항목은 시작 전에 사용자가 검토한다.

### 1-0. 준비 (사용자)

| 할 일 | 기한 | 확인 |
|---|---|---|
| ~~bun 설치~~ | 완료 (2026-12-25, 1.5.0. `~/.bun/bin`) | `bun --version` |
| 꽃 16종 · 꽃말 문구 검수 (`type_naming.md` §4) | 1-5 전 | 체크 표시 |

### 1-1. 모노레포 뼈대 + `packages/core` + 문서 맞추기 — 완료 (2026-12-25)

**결과**

| 기준 | 결과 |
|---|---|
| 타입 검사 | `bun run typecheck` 통과 (`packages/core` · `scripts`, strict) |
| 테스트 | `bun test` 53개 통과 (골든 케이스 15 · 직접 선택 9 · 표시 비율 10 · 문항 순서 · 데이터 무결성 · 위기 키워드) |
| 프롬프트 묶음 | 옮기기 전후 `--dry-run` 결과 77개 파일이 바이트 단위로 같음 (v2.7.0) |
| 점검 스크립트 | 리포트 카피 오류 0 · 상담 예시 오류 0 |
| 테스트가 실제로 잡는지 | 구현을 일부러 바꿔 확인: 역채점 무시 → 7개 실패, 동점 선택 무시 → 1개 실패 |

- 한 번에 돌리기: `bun run check`
- 알게 된 것: 모든 문항에 7로 답하면 역채점 문항 때문에 네 축 합계가 ±3에 그치고(강도 7, 모두 경계) 유형은 ENFJ가 된다. 규칙대로이며, 리포트의 경계 문구가 이 경우를 덮는다.
- 알게 된 것: 강도는 정확히 10이 될 수 없다(합계 4 → 9, 5 → 11). 그래서 경계 기준의 '미만'과 '이하'는 지금 데이터에서 같은 결과를 낸다.

아래는 계획 원문이다.

**뼈대**
- 루트 `package.json`(workspaces: `apps/*`, `packages/*`), 공통 `tsconfig`
- `lib/assessment` · `lib/chatbot`을 `git mv`로 `packages/core/src/`로 옮긴다(이력 유지)
- 진입점: `core/assessment` · `core/chatbot` · `core/chatbot/safety` (§0)
- `scripts/run_chat_eval.ts`의 import 3줄(`../lib/chatbot/…`)을 새 경로로 바꾼다. 그 밖은 건드리지 않는다(`architecture.md` §4)
- `data/` · `evals/` · `scripts/` · `docs/`는 위치를 바꾸지 않는다

**채점 골든 케이스** (`architecture.md` §5)
- `packages/core/test/golden/*.json`: 입력 응답 → 결과 JSON. 언어와 무관한 JSON으로 둬서 4단계 Kotlin 결과를 맞추는 데도 쓴다
- 케이스

  | 케이스 | 확인하는 것 |
  |---|---|
  | 전부 7 / 전부 1 | 역채점이 섞인 상태에서의 합계와 유형 |
  | 전부 4 | 네 축 모두 동점 → 추가 질문 응답이 없으면 오류, 있으면 `tieBroken: true` · 강도 0 |
  | 한 축 합계 ±4 | 강도 10% 미만 → `borderline: true` |
  | 한 축 합계 ±5 | 경계 바로 밖 → `borderline: false` |
  | 응답 누락 · 0 · 8 · 소수 | 오류 |
  | `selfSelectedResult` | 16유형 코드 통과, 그 밖은 오류, `axes` 없음 |
  | `buildPages` | 10쪽 × 6문항, 쪽마다 4축이 모두 있음, 같은 축이 연달아 나오지 않음(`user_flow_spec.md` §5.2) |
  | `toDisplayRatio` | 강도 0 → 50 : 50, 강도 100 → 100 : 0 |

- 데이터 무결성: `scoring.json`의 문항 id가 `questions.json`에 모두 있고, 축마다 15문항이며, 동점 질문이 축마다 1개씩 있다

**문서 맞추기** (2026-12-25 점검에서 찾은 불일치)

| 파일 | 고칠 곳 |
|---|---|
| `README.md` | 프롬프트 v2.4 → v2.7.0, 평가 48회 → 76회, 로컬 설정의 키 목록(Cloudflare 키), 폴더 구조(`lib/` → `packages/core`) |
| `docs/plan/overview.md` | "MBTI" 표기 6곳(용어 규칙), 한/일 비교가 장기 과제임을 표시(`report_spec.md` §6) |
| `docs/plan/user_flow_spec.md` §11.2 | "무료 AI 제공자 중 일부는 입력을 서비스 개선에 쓸 수 있다" → Workers AI 원칙에 맞게(`architecture.md` §3 원칙 5) |
| `docs/plan/chatbot_spec.md` 머리말 | 버전 v2.4 → v2.7 |
| `CLAUDE.md` · `AGENTS.md` | 아키텍처 절에 `packages/core`와 `bun run check` 한 줄, 1단계 계획서 위치 추가(두 파일 같은 내용) |
| `docs/plan/architecture.md` §3 · §4 | `lib/` 경로를 `packages/core`로, 진입점 셋 기록 |

**끝났다고 보는 기준**
- `tsc --noEmit` 통과, `bun test` 통과
- 옮기기 전과 후의 `bun scripts/run_chat_eval.ts --dry-run` 결과(`evals/chatbot/rendered/`)가 **바이트 단위로 같다.** 평가한 프롬프트가 그대로라는 증거다
- `python3 scripts/check_chat_replies.py --examples` 오류 0

### 1-2. 웹 뼈대 + 디자인 기반 — 완료 (2026-12-25)

**결과**

| 기준 | 결과 |
|---|---|
| 정적 생성 | `bun run build`에서 `/` · `/styleguide` 모두 정적(○ Static) |
| 테스트 | `bun test` 72개 통과 (1-1의 53개 + 토큰 2 · 꽃 파일과 문구 7 · 기기 저장 10) |
| 타입 검사 · 린트 | `bun run typecheck` · `bun run lint` 통과 |
| 화면 확인 | 빌드본을 띄워 390px · 데스크톱 폭으로 캡처해 확인: 글꼴 세 가지, 토큰 색, 꽃 16종, 가운데 480px 틀, 줄바꿈 |
| 문구 | 화면 코드에 직접 쓴 사용자용 문구 없음. 예외는 개발용 `/styleguide`의 영문 라벨뿐 |

**만든 것** (`apps/web`)

| 파일 | 내용 |
|---|---|
| `scripts/tokens.ts` · `scripts/prepare.ts` | `tokens.json` → `app/tokens.css`, `docs/design/assets` SVG → `public/`(복사본은 커밋 안 함). `dev` · `build` 전에 자동 실행 |
| `app/layout.tsx` · `app/globals.css` | 글꼴(`next/font`로 직접 호스팅), 전역 `word-break: keep-all`, 최대 폭 480 가운데 정렬, 움직임 줄이기 대응 |
| `lib/content.ts` | `data/*.json` 읽기, 꽃 · 계절 조회, 자리 표시 채우기(`fill`) |
| `lib/storage.ts` | `ptype.progress` · `ptype.result` 읽기 · 쓰기. 읽기 규칙은 순수 함수 |
| `lib/track.ts` | 분석 이벤트 12종의 빈 호출 자리 |
| `components/` | `Button` · `ButtonLink` · `Card` · `AppHeader` · `Footer` · `TabBar` · `MascotBubble` · `FlowerCircle` · `SeasonBadge` · `TypeChip` · `ProgressBar` |
| `app/styleguide/page.tsx` | 부품 미리보기(개발용). 1-6에서 뺀다 |
| `app/page.tsx` | 임시 홈. 1-3에서 랜딩으로 바꾼다 |

**데이터**
- `data/flowers.json` 새 파일(초안). `type_naming.md` §2 표 · SVG 파일명 · 토큰의 계절 이름과 같은지 테스트로 확인한다
- `data/flow-copy.json` v1.1.0: `design_spec.md` §6 문구 추가. 목록에 없던 것 세 가지도 넣었다 — `brand`(서비스명 · 한 줄 소개), `nav.label`("주요 메뉴"), `test.progressLabel`("답한 문항"). 뒤의 둘은 시안 마크업에 있던 스크린리더용 이름이다. **문구 검수 필요**

- 실행: `bun run dev` → `http://localhost:3000/styleguide`

아래는 계획 원문이다.

**뼈대**
- `apps/web`: Next.js(App Router) · TypeScript · Tailwind
- 버전은 착수할 때 공식 문서에서 확인해 이 문서 §0에 적는다
- 모든 경로를 정적으로 만든다(`architecture.md` §3 원칙 1). 서버 실행이 필요한 기능은 쓰지 않는다

**디자인 기반** (`design_spec.md` §3~§4)
- `docs/design/tokens.json` → CSS 변수 · Tailwind 테마. 값의 원본은 `tokens.json` 한 곳이다
- 글꼴: `next/font`로 고운바탕(400 · 700) · 고운돋움 · 개구(700). 고운돋움은 굵기가 하나라 가짜 굵게를 쓰지 않는다
- 전역 `word-break: keep-all`, 모바일 390 × 844 기준, 데스크톱은 최대 폭 480 가운데 정렬
- 공통 부품: 버튼(주 56 · 보조 50) · 카드 · 헤더 · 푸터(면책) · 하단 탭 바 · 움 말풍선 · 꽃 원 · 계절 배지 · 진행 바

**표시용 꽃 파일**
- `data/flowers.json` 새 파일, `_meta.status: "초안"`. 유형 코드 → 꽃 이름 · slug · 계절 · 꽃말
- 출처는 `type_naming.md` §2 표. 표와 파일이 어긋나지 않게 테스트로 16유형과 SVG 파일명(`docs/design/assets/flowers/{CODE}-{slug}.svg`)을 맞춰 본다
- SVG 원본은 `docs/design/assets`에 그대로 두고 빌드 때 웹으로 복사한다(최종 일러스트는 같은 파일명으로 교체)

**기기 저장 모듈** (`user_flow_spec.md` §11.1)
- `ptype.progress`, `ptype.result`. 모든 값에 `v`
- 저장된 진행 기록의 문항 버전이 지금 `questions.json`과 다르면 기록을 버리고 안내한다(§5.3)
- 판단 로직은 순수 함수로 빼서 `bun test`로 확인한다

**새 문구** (`design_spec.md` §6)
- 검수 후 `data/flow-copy.json`에 추가: `landing.mascotLine`, `landing.typesCard`, `landing.counselorsTitle`, `test.pageTitle`, `calculating.mascotLine`, `nav.*`
- `chatHub.*` · `share.card.*`는 해당 화면을 만들 때(2단계 · 중기) 넣는다
- 추가한 뒤 `python3 scripts/check_report_copy.py data/profiles.json`로 다른 데이터가 그대로인지 확인한다

**끝났다고 보는 기준**
- `next build`에서 모든 경로가 정적 생성으로 표시된다
- 화면 코드에 직접 쓴 문구가 없다(모두 `data/*.json`에서 읽음)
- 꽃 파일 · 저장 버전 테스트 통과

### 1-3. 랜딩 `/`

- 근거: `design_spec.md` §5.1, `user_flow_spec.md` §4
- 구성: 헤더 → 히어로 카드(움 · 말풍선 · 헤드라인) → 버튼 2개 → 16가지 꽃 둘러보기 카드 → 상담사 3명 카드 → 푸터(면책 · 개인정보 안내)
- 상태별 배너: 진행 중 기록이 있으면 "지난번에 {answered}문항까지 답했어요" + [이어서 하기] [처음부터], 저장된 결과가 있으면 [내 결과 다시 보기]. 시안에 없으므로 먼저 시안을 만든다
- `/privacy`는 자리 표시 화면만 둔다(본문은 3단계)
- 끝났다고 보는 기준: 시안과 나란히 놓고 확인(390 × 844), 세 가지 상태(처음 · 진행 중 · 결과 있음)가 각각 맞게 보인다

**결과 (2026-12-25) — 구현 완료, 시안 검토 대기(사용자)**

시안: 캔버스 '세계관 시안 1차' → 페이지 '3라운드 · 화면 구현'(https://claude.ai/artifact/XQ5p7qq3qa5ofFvQ6zbm4H#page-round3, 비공개), 마크업 · 이미지 `docs/design/mockups/round3/01-landing-states.*`

| 기준 | 결과 |
|---|---|
| 세 가지 상태가 시안대로 보인다 | 빌드본을 390 × 844로 띄워 처음 · 진행 중 · 결과 있음 · 결과 + 진행 중 · 확인 창을 캡처해 시안과 비교 |
| 동작 | [이어서 하기] → `/test`. [처음부터] → 진행 기록 삭제 후 `/test`. [다시 검사하기] → 확인 창 → [그만두기]는 닫힘(결과 유지), [다시 검사하기]는 `/test`(결과는 새 결과가 나올 때까지 유지). 문항 버전이 다른 기록은 '처음'으로 보이고 지워지지 않음 |
| 정적 생성 | `/`, `/chat`, `/privacy`, `/styleguide` 모두 정적 |
| 테스트 | `bun test` 82개 통과(랜딩 상태 6 · 상담사 파일 3 · 꽃 카드 1 추가) |
| 그 밖 | 다른 출처로 나가는 요청 없음, 가로 넘침 없음, 링크 · 버튼 높이 44px 이상, 콘솔 오류 없음 |

**시안에서 정한 것 (검토해 주세요)**

| 항목 | 내용 |
|---|---|
| 검사 진행 중 | 히어로 아래에 진행 카드(문구 + 10칸 진행 바 + [이어서 하기] [처음부터]). **[검사 시작하기]는 숨긴다** — 검사 버튼이 셋이 되지 않게 |
| 결과 있음 | 내 꽃 카드(꽃 원 · 계절 배지 · 유형 코드 · 꽃 이름 + [내 결과 다시 보기]). **[검사 시작하기]는 [다시 검사하기]로 바뀌고** 누르면 확인 창(`result.retakeConfirm`)이 뜬다 |
| 결과 + 진행 중 | 내 꽃 카드와 진행 카드를 함께 보여 주고, [다시 검사하기]는 숨긴다 |
| [처음부터] | 확인 없이 바로 기록을 지우고 검사로 간다(확인 문구가 데이터에 없다) |
| 확인 창 | 가운데 흰 카드 + 어두운 바탕. [그만두기](새순) [다시 검사하기](잎). 1-4 · 1-5의 다른 확인에도 같은 부품을 쓴다 |
| 꽃 둘러보기 카드 | 2라운드 시안은 제목이 두 줄로 끊겼다. 꽃을 **계절마다 하나씩 4개**로 줄이고 오른쪽 화살표를 넣어 한 줄에 들어가게 했다 |

**만든 것**

| 파일 | 내용 |
|---|---|
| `apps/web/app/page.tsx` | 랜딩. 문항 본문은 브라우저로 보내지 않고 문항 버전과 쪽별 id만 넘긴다 |
| `apps/web/components/landing/` | `HeroCard` · `LandingActions`(상태 카드 + 버튼, 브라우저에서 기기 저장 값을 읽음) · `TypesCard` · `CounselorCards` |
| `apps/web/components/ConfirmDialog.tsx` | 확인 창(브라우저 `dialog`). Esc · 바깥 누르기로 닫히고 처음 초점은 [그만두기] |
| `apps/web/components/Button.tsx` | `tint`(새순 바탕) 변형과 `size="inline"`(52) 추가 |
| `apps/web/lib/landing.ts` | 저장 값 → 랜딩 상태(순수 함수) |
| `apps/web/lib/storage.ts` · `useStoredRaw.ts` | 지우지 않고 읽기, 저장소가 바뀌면 다시 그리기 |
| `apps/web/app/privacy` · `app/chat` | 자리 표시 화면("준비 중이에요"). `/chat`은 1-5에서 만들 예정이던 것을 랜딩 링크 때문에 먼저 뒀다 |
| `docs/design/assets/scenes/garden.svg` | 히어로의 정원 그림(시안의 SVG 그대로) |

**데이터**
- `data/counselors.json` 새 파일: 상담사 id → 이름 · 라벨 · 캐릭터
- `data/flow-copy.json` v1.2.0: `placeholder`(준비 중이에요 / 이 화면은 곧 열려요. 조금만 기다려 주세요. / 홈으로) 추가. **문구 검수 필요**

**아직 연결되지 않은 곳**: `/test`, `/types`, `/result`는 1-4 · 1-5에서 만든다. 그때까지 이 링크는 '찾을 수 없음' 화면으로 간다

### 1-4. 검사 `/test`

- 근거: `design_spec.md` §5.2 · §5.3, `user_flow_spec.md` §5 · §6
- 문항: 10쪽 × 6문항, "첫 번째 화분" … "열 번째 화분", 진행 바 10칸
- 응답: 7점 원(양끝이 크고 가운데가 작음, 색은 잎 한 가지). 답하면 다음 미응답 문항으로 스크롤. [다음]은 6문항을 모두 답해야 활성
- 접근성: `role="radiogroup"` + `role="radio"`, `aria-label`은 `questions.json`의 7단계 라벨, 진행 바 `role="progressbar"`
- 저장: 응답할 때마다 기기에 저장. 새로고침 · 재방문 시 [이어서 하기] [처음부터]
- 동점 추가 질문: 합계 0인 축만 2지선다(최대 4개). 시안이 없으므로 먼저 만든다
- 결과 정리 중: 1.5초(2초 이하), 움직임 줄이기 설정이면 정지 화면
- 끝났다고 보는 기준
  - 60문항 완료 → `/result`로 이동하고 결과가 골든 케이스와 같다
  - 중간에 새로고침해도 답과 쪽이 유지된다
  - 전부 4로 답하면 추가 질문 4개가 나오고, 고른 대로 유형이 정해진다
  - 문항 버전을 바꾼 상태로 들어오면 기록을 버리고 안내가 뜬다(`architecture.md` §5)

### 1-5. 리포트 `/result` · `/types` · `/types/[code]`

- 근거: `design_spec.md` §5.4 · §5.5, `user_flow_spec.md` §7, `report_spec.md` §2~§3
- 섹션: `data/report-sections.json`의 13개 섹션 순서 · 제목 그대로. `/result`와 `/types/[code]`는 같은 리포트 컴포넌트를 쓰고 성향 스펙트럼과 상단 배너만 다르다
- 꽃 도감 카드: 계절 배지 → 꽃 원 + 코드 + 꽃 이름 + 꽃말(`data/flowers.json`) → 거울 문장(`profiles.json` `mirror`)
- 성향 스펙트럼: `toDisplayRatio`로 표시 비율, 경계 · 동점 문구(`report-sections.axes`). 직접 선택한 결과에는 대체 카드(`selfSelectedAxesCard`)
- 섹션 칩 내비: [나 · 일 · 사랑 · 궁합 · 관계 · 성장], 스크롤하면 상단 고정
- 공유: Web Share API로 `/types/[code]` 링크. 지원하지 않으면 링크 복사 + "링크를 복사했어요". 개인 수치는 넣지 않는다
- 상담 CTA: `/chat` 자리 표시 화면으로 연결(§0)
- `/types`: 16가지 꽃 목록 + 직접 선택. 검사 결과가 이미 있으면 덮어쓰기 확인. 시안이 없으므로 먼저 만든다
- `/types/[code]`: 16개 정적 생성, 상단 배너 "이 유형이 궁금했나요?" + [나도 검사해 보기]
- `profiles.json`(190KB)은 서버 컴포넌트에서 유형별로 읽는다. 브라우저 묶음에 통째로 넣지 않는다
- 끝났다고 보는 기준
  - 16유형 페이지가 모두 만들어지고, 계절 색이 유형 간 우열 없이 보인다
  - 검사 결과 · 직접 선택 · 공유 링크 세 가지 진입이 각각 맞게 보인다
  - 공유한 주소에 개인 수치가 없다

### 1-6. 마무리 점검

- §4의 완료 기준을 모두 확인한다
- 대비 4.5:1 이상(연한 바탕 위 글자는 짙은 잎 `#3B5E3F`), 터치 영역 44px 이상
- `README.md`의 진행 상황과 `architecture.md` §1의 상태를 갱신한다
- 2단계 계획서를 쓰기 전에 넘길 것을 정리한다: 상담 CTA 자리, `track()` 호출 자리, `core/chatbot` 진입점

---

## 3. 화면 작업 방식 (1-3 ~ 1-5 공통)

`user_flow_spec.md` §14를 그대로 따른다. 한 번에 한 화면씩 한다.

1. 화면 시안(HTML)을 Artifact로 올린다.
2. Claude 데스크탑에서 함께 보며 조정한다(배치 · 문구 · 색 · 크기).
3. 합의한 시안을 Next.js 컴포넌트로 옮긴다.
4. 실제 화면을 다시 확인한다.

시안이 없는 화면(`design_spec.md` §7 중 1단계에 해당하는 것)

| 화면 | 항목 |
|---|---|
| ~~이어서 하기 배너 · 내 결과 다시 보기~~ | 1-3 (2026-12-25 3라운드 시안) |
| 동점 추가 질문(2지선다) | 1-4 |
| `/types` 목록 · 직접 선택 확인 | 1-5 |
| `/types/[code]` 상단 배너 | 1-5 |

같은 기준(`design_spec.md` §3~§4)으로 만든다. 큰 판단이 필요하면 캔버스에 3라운드로 올린다.

---

## 4. 1단계 완료 기준

`architecture.md` §5의 세 가지에 화면 확인을 더했다.

| # | 기준 | 확인 방법 |
|---|---|---|
| 1 | 채점 골든 케이스 통과 | `bun test` |
| 2 | 기존 점검 스크립트 통과 | `python3 scripts/check_report_copy.py data/profiles.json`, `python3 scripts/check_chat_replies.py --examples` |
| 3 | 문항 버전이 바뀌면 진행 기록을 버리고 안내 | `bun test` + 화면에서 직접 |
| 4 | 검사 · 리포트가 API를 부르지 않음 | `next build` 결과가 모두 정적, 브라우저 네트워크 기록에 API 호출 없음 |
| 5 | 평가한 프롬프트가 그대로 | `--dry-run` 결과가 옮기기 전과 같음(1-1) |
| 6 | 전체 흐름 | 모바일 폭에서 검사 → 동점 질문 → 결과 → 공유 → 유형 페이지 → 다시 검사 |

---

## 5. 지킬 것

- 문구는 `data/*.json`이 원본이다. 시안 속 문구와 다르면 데이터를 따른다(`docs/design/README.md`).
- 세계관은 장식과 이름에만 쓴다. 리포트 본문을 세계관 은유로 덮지 않는다(`design_spec.md` §1).
- 꽃 · 계절은 크기 · 밝기 · 순서로 차이를 두지 않는다(우열 없음).
- 평가 세트 · 채점표 · 점검 스크립트 · 모델 답변은 고치지 않는다(`CLAUDE.md`).
- `data/profiles.json`의 `nickname`과 `data/chatbot-prompts.json`은 1단계에서 바꾸지 않는다(§0).

---

## 6. 미결

| 항목 | 정할 때 |
|---|---|
| 꽃 16종 · 꽃말 최종 검수 | 1-5 전 (사용자) |
| 서비스명 '피어나'(가칭) 상표 검색 | 3단계 전. 그때까지 화면의 로고 글자는 가칭으로 둔다 |
| 캐릭터 최종 일러스트 | 미정. 지금은 스케치 SVG를 쓴다 |
| `/privacy` 본문 · 법률 검토 | 3단계 (`user_flow_spec.md` §15) |
| 분석 도구 | 3단계 |
| ~~랜딩 상담사 카드의 이름 · 라벨 출처~~ | 2026-12-25 화면용 파일 `data/counselors.json`으로 결정(§0) |
| 3라운드 랜딩 시안 검토(§2 1-3 "시안에서 정한 것") | 사용자. 바꿀 곳이 있으면 시안과 화면을 같이 고친다 |
| `data/flow-copy.json` v1.1.0 · v1.2.0 새 문구 검수 | 사용자 |
| '찾을 수 없음' 화면(한국어) | 1-6. 지금은 Next.js 기본 화면이다 |
| 데이터 별칭을 꽃 이름으로 교체 + 상담 재평가 | 꽃 이름 확정 뒤 (`type_naming.md` §5) |
| 상담 프롬프트 v2.8(자해 수단 언급 시 112 · 119 안내 누락) | 1단계와 별도 (`prompt_tuning_workflow.md` §5) |
