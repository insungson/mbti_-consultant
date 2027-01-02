# 16가지 성격 유형 검사 서비스

[16personalities.com](https://www.16personalities.com)과 유사한 **무료 성격 유형 검사 서비스**입니다.
사전 제작된 데이터(JSON)를 기반으로 검사·결과 제공·유형별 AI 조언 챗봇을 목표로 합니다.

> 모든 사용자 대면 콘텐츠는 **한국어**, 코드/변수명은 영어입니다.

---

## 📌 프로젝트 개요

- **무료** 성격 유형 검사 — 60문항 7점 리커트 척도로 4개 축을 측정해 16가지 유형 중 하나를 판별
- **사전 제작 데이터 기반** — 별도 백엔드 DB 없이 정적 JSON으로 검사·프로필·궁합·유명인 데이터를 제공
- **유형별 AI 챗봇** — 검사 완료 후 판별된 유형에 대해 성장·관계·직업 조언을 해주는 대화형 챗봇

### 용어·콘텐츠 원칙
- "MBTI" 상표 직접 사용 지양 → **"성격 유형 검사"**, **"16가지 성격 유형"** 표현 사용
- 16가지 유형은 **우열이 없으며** 각자 고유한 가치를 가짐
- 모든 콘텐츠는 **칼 융의 인지기능 이론**(Se/Si/Ne/Ni/Te/Ti/Fe/Fi)에 기반

---

## 🚦 현재 진행 상황

> 한 줄 요약: **데이터 + 검사 채점·챗봇 로직 레이어, 유저 플로우 설계, 디자인 1차 시안, 상담 프롬프트 v2.7은 완성**, **1단계(웹 검사·리포트)는 구현을 마치고 검토를 기다리는 중**입니다. 모노레포 뼈대와 채점 테스트(1-1), 웹 뼈대와 디자인 기반(1-2), 랜딩(1-3) · 검사(1-4) · 리포트와 유형 페이지(1-5)를 만들고 마무리 점검(1-6)까지 끝냈습니다. 3라운드 시안과 새 문구는 검토 대기이고, 2단계(상담 API · 화면)는 API 쪽(2-1 뼈대 · 2-2 상담 호출 스트리밍 · 2-3 사용 한도와 봇 차단)과 웹의 상담 기반(2-4), 상담 진입 화면(2-5: 허브 · 유형 게이트 · 첫 진입 안내 · 만 14세 미만), 대화 화면(2-6: 실제 모델과 세 상담사 확인)을 만들고 마무리 점검(2-7)까지 했습니다. Cloudflare Tunnel을 거친 스트리밍 확인 하나는 3단계 첫 항목으로 넘겼습니다 (2026-12-27).

### ✅ 완료 — 데이터 레이어 (`data/`)
| 파일 | 상태 | 내용 |
|------|------|------|
| `questions.json` | ✅ v1.1 | 60문항 (4축 × 15문항), 7점 리커트 척도, 역채점 포함. 화면 표시 순서(`presentation`: 한 페이지 6문항, 축 교차)와 동점 해소 2지선다 4문항(`tieBreakers`) |
| `scoring.json` | ✅ v1.1 | 축별 매핑·계산 로직·결과 포맷·turbulence(A/T) 규칙. 동점(축 합계 0) 추가 질문 규칙(`tieBreak`)과 경계 표시 기준(`borderline`, 강도 10% 미만) |
| `profiles.json` | ✅ **v2** | 16유형 전체. 리포트용 "거울" 카피(해요체)를 적용했고 새 필드를 추가했다(`mirror`·`careers.workStyle`·`compatPreview`·`socialTips`·`growthMessage`, 약점 `recovery`). `introduction`은 '더 알아보기' 해설용으로 유지 |
| `compatibility.json` | ✅ v1.1 | 16×16 = 256 페어 궁합 매트릭스. 양방향 점수를 대칭으로 정리했고, 궁합 미리보기의 기준 데이터다 |
| `famous-people.json` | ✅ v1.1 | 유형별 유명인 6~8명. 논란 인물을 제외했고, 화면 표시용 `featured` 4명을 지정했다(유형은 모두 추정치) |
| `report-sections.json` | ✅ v1.2 | 결과 리포트 공통 메타 — 섹션 순서·제목, 섹션 칩, 상담 연결 CTA, 성향 축 설명(경계·동점 문구 포함), 궁합 라벨, 고정 안내 문구, 유형 직접 선택 시 대체 카드 |
| `flowers.json` | 🌱 초안 v0.1 | 16유형 → 꽃 이름 · 계절 정원 · 꽃말. **화면 표시 전용**(리포트 본문과 상담 프롬프트는 `profiles.json`의 별칭 그대로) |
| `counselors.json` | ✅ v1.0 | 상담사 이름 · 라벨 · 캐릭터. **화면 표시 전용**(원본은 `chatbot-prompts.json`, 테스트로 둘이 같은지 확인) |
| `chat-display.json` | ✅ v1.0 | 상담 화면에 보이는 것: 인사말 · 추천 질문 · 면책 · 상담 자원(전화 · 문자 연결 정보) · 위기 키워드. **`chatbot-prompts.json`에서 뽑아 만든다**(`bun run chat-display`, 손으로 고치지 않는다) |
| `flow-copy.json` | ✅ v1.7 | 리포트 밖 화면 문구 — 랜딩, 검사 안내·이어 하기, 동점 질문, 공유, 유형 선택, 상담 게이트·첫 진입 안내(만 14세 확인), 대화 화면, 오류·한도, 도움받을 곳 |
| `questions-cultural.json` / `scoring-cultural.json` / `cultural-compatibility.json` | ✅ | 문화권 관련 보조 확장 데이터 |

### ✅ 완료 — 기획 문서 · 리포트 · AI 챗봇 사전 준비
| 파일 | 내용 |
|------|------|
| `docs/plan/architecture.md` | 시스템 아키텍처 — 웹(Next.js)·API 서버(Hono)를 맥미니 홈서버 + Cloudflare Tunnel로 운영, 원칙·저장소 구조·단계별 완료 기준·앱 대비 규칙 (1~3단계 확정) |
| `docs/plan/privacy_review.md` | 개인정보 안내의 사실 확인표(문장 ↔ 근거 코드 · 테스트 · 공식 문서) · 법률 검토에 가져갈 질문 목록 · 사용자가 정할 것 (2026-12-27, 초안) |
| `docs/plan/stage1_plan.md` | 1단계 계획서 — 모노레포 뼈대 · `packages/core` · 채점 테스트 · 웹 뼈대 · 랜딩 · 검사 · 리포트 항목과 완료 기준 (2026-12-25, 1-1 ~ 1-6 구현 완료 · 검토 대기) |
| `docs/plan/stage2_plan.md` | 2단계 계획서 — API 서버(Hono) · 상담 스트리밍 · 사용 한도 · 봇 차단 · 상담 화면 항목(2-0 ~ 2-7), API 계약 초안, 완료 기준 (2026-12-25 작성, **2-1 ~ 2-7 완료 · Tunnel 스트리밍 확인은 3단계로 넘김**) |
| `docs/plan/stage3_plan.md` | 3단계 계획서 — 맥미니 실행 구성(launchd · 릴리스 폴더) · Cloudflare Tunnel 연결과 스트리밍 확인 · 검색과 공유와 보안 머리 · 분석 수집 · `/privacy`와 법률 검토 자료 · 감시와 운영 문서 · 출시 전 점검(3-0 ~ 3-8), 제안 P1 ~ P16, 완료 기준 12개 (2026-12-27 초안, **사용자 검토 대기**) |
| `docs/plan/chatbot_spec.md` | 챗봇 설계서 — 응답 구조·캐릭터 시트·금지선·위기 대응·평가 시나리오 |
| `docs/plan/chatbot_eval_plan.md` | 상담 품질 평가·개선 계획 — 평가 단계(L0~L4), 버전 올리는 기준(안전 관문), 아키텍처 결정 뒤 정할 것 |
| `evals/chatbot/` | 상담 평가 세트 원본 — 시나리오 44개(`scenarios.json`), 채점표(`rubric.json`), 돌리는 법·결과 형식(`README.md`) |
| `scripts/run_chat_eval.ts` | 상담 평가 실행([bun](https://bun.sh) 필요) — 프롬프트 묶음 뽑기(`--dry-run`), Claude CLI·Codex CLI·연결 명령(`--call`)으로 시나리오 76회 실행 → `evals/chatbot/results/` |
| `.agents/skills/chat-eval/` | 상담 평가 스킬 — Codex·Antigravity·Claude Code가 같은 절차와 기준(`evals/chatbot/README.md`)으로 평가를 돌리고 채점하게 하는 안내 |
| `.agents/skills/dev-flow/` · `dev-standards/` · `review-rubric/` | 개발 흐름 스킬 — 기능을 더하거나 고칠 때의 순서(구현 → 게이트 → 독립 검토 · 화면 확인 → 수정)와 그 기준. Claude Code에서는 `.claude/agents/`의 `dev-orchestrator` · `change-reviewer` · `screen-checker`가 역할을 나눠 맡는다 |
| `scripts/check_chat_replies.py` | 상담 답변 자동 점검 — 예시 대화 점검(`--examples`), 평가 결과 채점·통과율·기준선 비교 |
| `docs/plan/report_spec.md` | 결과 리포트 사양 — 섹션 구성·데이터 스키마·CTA·변경 기록 |
| `docs/plan/copy_tone_guide.md` | "거울" 카피 톤 가이드 — 리포트·공유 카드·CTA 공통 문체 규칙 |
| `docs/plan/user_flow_spec.md` | 유저 플로우 설계 — 검사 → 리포트 → 상담 화면 흐름, 채점 규칙(동점·경계), 위기 카드·면책 위치, 저장·개인정보, 분석 이벤트 |
| `packages/core/src/assessment/*.ts` | 검사 순수 모듈(브라우저·서버 공용) — 문항 페이지 나누기, 축 합계·동점 확인·유형 판정, 스펙트럼 표시 비율 |
| `scripts/check_report_copy.py` | 리포트 카피 검사(톤 금지 패턴·스키마·길이·유형 간 반복). 카피를 고친 뒤 `python3 scripts/check_report_copy.py data/profiles.json` |
| `data/chatbot-prompts.json` | **v2.7.0** (2026-11-25 채택, v2.5~v2.7 변경은 `docs/plan/chatbot_spec.md` §0) — 페르소나 3종(지온/하랑/다온) + 인정→탐색→격려→안전 응답 구조 + 대화 이어 가기 규칙(사용자가 요청한 대화 방식 우선) + 캐릭터별 듣는 방식·말투·금지선·예시 대화(세 번 주고받기, 거절·정정·의심 장면 포함) + 공통 가드레일 + 위기 대응 프로토콜(상담 자원 전화·문자 연결 정보 포함) + 추천 질문 + 대화 첫 인사말 |
| `data/ai-providers.json` | 상담에 쓰는 AI 제공자 설정 v2.0.0 — Cloudflare Workers AI(Gemma 4 26B, 생각 끔) 하나, 폴백 없음. temperature · 최대 길이는 평가 연결 명령이 같이 읽는다 |
| `data/chat-limits.json` | 상담 메시지 길이(500자) · 이력(12개) · 사용 한도(기기당 하루 30회 · IP당 100회 · 분당 6회 · 전체 하루 170건) · 세션 유효 시간. API와 웹이 같이 읽는다. 유료로 바꾸면 전체 상한만 올린다 |
| `packages/core/src/analytics/index.ts` | 분석 이벤트 12종과 속성마다 받을 수 있는 값의 목록(웹 · API 공용). 여기 없는 것은 세지 않는다 |
| `packages/core/src/chatbot/*.ts` | 프레임워크 무관 순수 TS 모듈 (프롬프트 조립 + 폴백 호출 + 위기 감지 안전망) |
| `packages/core/test/` | 채점 골든 케이스(`golden/assessment-cases.json`, 앱 단계에서도 같은 파일로 대조) · 문항 순서 · 데이터 무결성 · 위기 키워드 테스트. `bun test` |

### ✅ 완료 — 디자인 1차 확정 (`docs/design/`, 2026-10-30)
| 파일 | 내용 |
|------|------|
| `docs/design/README.md` | 디자인 폴더 안내. **여기부터 읽기** |
| `docs/design/design_spec.md` | 세계관 '마음 정원'(가칭 서비스명 '피어나') · 캐릭터 · 공통 규칙 · 화면 8종 상세 · 새 문구 · 시안 없는 화면 |
| `docs/design/type_naming.md` | 16유형 → 16가지 꽃 · 네 계절 정원 매핑 (**초안**, 확정 전에는 데이터 별칭을 바꾸지 않음) |
| `docs/design/tokens.json` | 색 · 계절 색 · 글꼴(고운바탕/고운돋움/개구) · 글자 크기 · 모서리 · 크기 |
| `docs/design/mockups/round2/` | 시안 보드 5장 (PNG + 브라우저로 여는 HTML) |
| `docs/design/assets/` | 꽃 16종 · 캐릭터 4종(움 · 지온 · 하랑 · 다온) SVG 스케치 |

### 🔧 구현 완료 · 검토 대기 — 1단계 (`docs/plan/stage1_plan.md`)
- ✅ 1-1 모노레포 뼈대(bun workspaces) · `lib/` → `packages/core` · 채점 골든 케이스 (2026-12-25)
- ✅ 1-2 웹 뼈대(`apps/web`, Next.js 16 · Tailwind 4) · 디자인 토큰 · 글꼴 · 공통 부품 · 표시용 꽃 파일 · 기기 저장 (2026-12-25)
- 🔶 1-3 랜딩 `/` (처음 · 검사 진행 중 · 결과 있음) 구현, 3라운드 시안 검토 대기 (2026-12-25)
- 🔶 1-4 검사 `/test` (문항 10쪽 · 응답마다 저장 · 이어 하기 · 동점 추가 질문 · 결과 정리 중) 구현, 3라운드 시안 검토 대기 (2026-12-25)
- 🔶 1-5 리포트 `/result` · 유형 목록 `/types` · 공개 유형 페이지 `/types/[code]` (13개 섹션 · 성향 스펙트럼 · 섹션 칩 · 공유 · 유형 직접 선택) 구현, 3라운드 검토 대기 (2026-12-25)
- ✅ 1-6 마무리 점검 — 완료 기준 6개 확인, 화면 상태 28개의 대비 · 누르는 영역 · 접근성 기본 점검, 한국어 없는 주소 · 오류 화면 (2026-12-25)
- 화면은 `docs/design/` 시안을 기준으로 만들고, 실제 화면을 Claude 데스크탑에서 함께 보며 조정한다 (`docs/plan/user_flow_spec.md` §14)

### 🔧 진행 중 — 2단계 (`docs/plan/stage2_plan.md`)
- ✅ 2-1 API 뼈대(`apps/api`, Hono 5 · bun) · 계약 문서 `apps/api/openapi.json` · 오류 한 가지 모양 · 본문 없는 로그 · `GET /api/v1/health` (2026-12-26, 검토 대기)
- ✅ 2-2 상담 호출 `POST /api/v1/chat`(SSE 스트리밍) · 제공자 설정 v2(Cloudflare Workers AI 하나) · 위기 메시지는 제공자가 실패해도 고정 안내 · 실제 호출 확인 · 이력 12개 확정 (2026-12-26, 검토 대기)
- ✅ 2-3 사용 한도(기기 · IP · 분당 · 전체, SQLite 카운터에는 해시와 횟수만) · 봇 차단(Turnstile → 세션 토큰 `POST /api/v1/session`) · 무료 한도 안에서 시작(전체 하루 170건) (2026-12-26, 검토 대기)
- ✅ 2-4 웹의 상담 기반: 화면용 상담 데이터(`chat-display.json`) · 기기 저장(대화 · 만 14세 확인 · 기기 id) · API 호출 모듈(세션 · SSE · 끊기) · 브라우저 쪽 위기 감지 · 상담사 주소 문지기 (2026-12-27, 검토 대기)
- ✅ 2-5 상담 진입 화면: 상담 허브(`/chat`) · 상담사 주소(`/chat/[personaId]`)의 유형 게이트 → 유형 고르기 창 → 첫 진입 안내(만 14세 확인) → 대화 자리, 만 14세 미만 안내 화면, 리포트의 상담 카드 연결(추천 질문 번호 · 상대 유형) (2026-12-27, 검토 대기)
- ✅ 2-6 대화 화면: 말풍선(답변이 오는 대로 이어 붙음) · 추천 질문 · 위기 안내 카드 · [도움받을 곳] · [상담사 바꾸기] · 대화 지우기 · 하랑의 상대 유형 · 오류와 한도 안내 · 봇 확인(Turnstile), 실제 모델로 세 상담사와 확인 (2026-12-27, 검토 대기)
- ✅ 2-7 마무리 점검: 완료 기준 10개 가운데 9개 통과(검사 · 리포트는 API 없이, 리포트 → 상담 전체 흐름 포함). 중간의 프록시가 스트림을 압축해 한꺼번에 보내는 문제를 찾아 고침(`no-transform`) (2026-12-27, 검토 대기)
- ➡️ 완료 기준 5(Tunnel을 거친 스트리밍)는 3단계 첫 항목으로 넘김 (2026-12-27 결정)

### 🚧 진행 중 — 3단계 (맥미니 서버 + 출시 준비)
- 계획서 `docs/plan/stage3_plan.md`: 항목 3-0(사용자 준비) ~ 3-8(출시 전 점검 · 일반 공개). 운영 서버는 지금 작업하는 맥미니다
- ✅ 3-1 실행 구성 (2026-12-27): `deploy/` — 릴리스 폴더(`/opt/ptype`)에 꺼내 설치 · 검사 · 빌드 · 시운전한 뒤 바꾸는 배포(`deploy/release.sh`), 되돌리기(`deploy/rollback.sh`), 부팅할 때 뜨고 죽으면 다시 뜨는 launchd 서비스(웹 · API · 다시 띄우기 · 로그 정리), 서비스 전용 계정, `127.0.0.1` 전용. 관리자 권한 없이 내 계정 영역에서 돌려 확인했다(배포 · 되돌리기 · 고장 낸 릴리스의 자동 되돌리기 · 다시 뜨기 · 로그에 본문 없음). **운영 등록(`sudo`)과 재부팅 확인은 사용자 몫** — `deploy/README.md` §2
- ✅ 3-3 웹 마무리 (2026-12-27): `robots.txt` · `sitemap.xml`(공개 화면 18개) · 대표 주소 · 공유 미리보기 그림 17장 · 아이콘 · 홈 화면 정보, 보안 머리(CSP 등), `public/` 그림 캐시. 일반 공개 전에는 사이트 전체가 검색에서 빠진다(`SITE_INDEXING=on`으로 빌드해야 열린다). 그림 검토: `docs/design/mockups/round3/06-share-preview.png`
- ✅ 3-4 분석 수집 (2026-12-27): 이벤트 12종을 우리 API가 날짜별 횟수로만 센다(`POST /api/v1/events`, 정의 `packages/core/src/analytics`). 기기 id · 주소 · 쿠키 · 내용 없음. 보는 명령 `deploy/events.sh`(개발: `bun run events`). 검사 · 리포트는 API가 없어도 그대로 동작한다
- 🟡 3-5 개인정보 안내 (2026-12-27): `/privacy` 본문 초안(`data/privacy.json`)과 법률 검토 자료(`docs/plan/privacy_review.md`: 데이터 흐름 · 문장 35개의 사실 확인표 · 질문 10개). **법률 검토 · 운영자와 문의처는 사용자 몫** — 그 전에는 초안 알림이 뜨고 검색에서 빠진다
- 🟡 3-7 감시 · 운영 문서 (2026-12-27): `deploy/README.md`에 장애 때 볼 순서 · 키 바꾸기 · 사용량 보기와 유료 전환 · 맥미니 설정 · 감시 · 원격 관리. 상담 사용량 `deploy/usage.sh`, 맥미니 설정 점검 `deploy/host-check.sh`(둘 다 읽기만). 감시 서비스 후보 정리(제안: UptimeRobot). **감시 계정 등록(도메인 뒤) · 문서 따라 해 보기 · 전원 확인은 사용자 몫**
- ⬜ 3-2 Tunnel 연결 · 스트리밍 확인, 3-6 캐시 검증, 3-8 출시 전 점검 — **모두 도메인 대기.** 도메인 없이 되는 부분은 미리 해 뒀다(2026-12-27): 봇 확인의 주소 확인(`TURNSTILE_HOSTNAMES`) · Tunnel 설정 만들기(`deploy/tunnel-config.sh`)와 연결 순서 초안(`deploy/README.md` §16) · 캐시 조건 확인 · 빌드본 자동 점검(화면 상태 136개, 문제 0건) · 속도 수치(글꼴 미리 받기 결함을 고쳐 첫 방문에 받는 양이 화면당 약 2MB → 0.5 ~ 0.8MB) · 실기기 확인표(`docs/plan/device_checklist.md`)

---

## 📂 디렉터리 구조

```
mbti_nextjs/
├── CLAUDE.md                  # 프로젝트 규칙 (콘텐츠 원칙·용어·데이터 구조)
├── README.md                  # 이 문서
├── data/                      # 정적 콘텐츠 데이터 (검사·결과·챗봇)
│   ├── questions.json         # 60문항 질문지
│   ├── scoring.json           # 점수 산출 규칙
│   ├── profiles.json          # 16유형 상세 프로필 (v2: 리포트 거울 카피)
│   ├── compatibility.json     # 16×16 궁합 매트릭스 (대칭)
│   ├── famous-people.json     # 유형별 유명인 (featured 4명)
│   ├── report-sections.json   # 결과 리포트 공통 메타 (섹션·CTA·안내 문구)
│   ├── flow-copy.json         # 리포트 밖 화면 문구 (랜딩·검사·상담 안내·오류)
│   ├── flowers.json           # 16유형 → 꽃 이름·계절 (초안, 화면 표시 전용)
│   ├── counselors.json        # 상담사 이름·라벨·캐릭터 (화면 표시 전용)
│   ├── chatbot-prompts.json   # 챗봇 페르소나·프롬프트
│   ├── ai-providers.json      # 상담 AI 제공자 설정 (Cloudflare Workers AI 하나)
│   ├── chat-limits.json       # 상담 메시지 길이 · 이력 · 사용 한도
│   ├── chat-display.json      # 상담 화면용 (인사말 · 추천 질문 · 면책 · 상담 자원 · 위기 키워드, 프롬프트 파일에서 만든다)
│   └── *-cultural.json        # 문화권 확장 데이터
├── package.json               # bun workspaces (apps/*, packages/*) · bun run check · bun run gate
├── tsconfig.base.json         # 공통 TypeScript 설정
├── apps/web/                  # @repo/web — Next.js 16 (App Router) · Tailwind 4. 모든 경로 정적 생성
│   ├── app/                   # layout(글꼴) · globals.css · tokens.css(자동 생성) · 화면
│   ├── components/            # 공통 부품 (버튼 · 카드 · 헤더 · 푸터 · 탭 바 · 움 말풍선 · 꽃 원 · 진행 바 · 확인 창), landing/ · test/ · report/ · chat/ (화면별 부품)
│   ├── lib/                   # content(data 읽기) · storage(기기 저장) · landing(랜딩 상태) · testFlow(검사 상태 전환) · report(리포트 내용, 서버 전용) · resultView(결과 보기) · track(분석 이벤트 자리) · chatDisplay(상담 화면용 데이터, 서버 컴포넌트 전용) · chatStorage(대화 · 만 14세 확인 · 기기 id) · chatApi(세션 · SSE) · chatErrors · chatSafety(브라우저 쪽 위기 감지) · chatEntry(상담 진입 판단 · 주소 값) · chatRoom(대화 상태) · turnstile(봇 확인 토큰)
│   ├── scripts/               # tokens.json → CSS, 디자인 SVG → public 복사 (dev · build 전에 자동), 빌드 뒤 브라우저 묶음 점검, screen/ (화면 확인 도구 — 머리 없는 Chrome)
│   └── test/                  # bun test — 토큰 · 색 대비 · 꽃 파일 · 기기 저장 · 랜딩 상태 · 상담사 파일 · 검사 흐름 · 리포트 · 주소 문지기 · 상담(화면용 데이터 = 원본 · 저장 · API 호출 · 실제 API 앱에 붙여 보기 · 진입 판단과 주소 값)
├── apps/api/                  # @repo/api — Hono 5 · bun. 주소는 /api/v1 아래 (2단계)
│   ├── src/                   # app(경로 · 오류 처리 · 계약 문서) · server(실행) · config(환경변수) · errors · log(본문 없는 로그) · limits · session(서명 토큰) · turnstile(봇 확인) · usage(한도 카운터) · middleware/ · routes/(health · session · chat)
│   ├── scripts/               # 계약 문서 만들기, 실제 모델 호출 확인(check_live_chat.ts)
│   ├── openapi.json           # API 계약 (코드에서 만든다: bun run openapi. 앱은 이 파일로 모델을 만든다)
│   └── test/                  # bun test — 계약 = 코드 · 오류 모양 · 로그에 내용 없음 · 기기 id · 설정 · 상담 경로(가짜 제공자) · 세션 · 사용 한도
├── packages/core/             # @repo/core — 웹·API·평가 스크립트가 함께 쓰는 순수 모듈
│   ├── src/assessment/        # 검사 순수 모듈 (브라우저·서버 공용) → @repo/core/assessment
│   │   ├── types.ts           # 응답·축 결과·검사 결과 타입
│   │   ├── order.ts           # 문항 페이지 나누기 (presentation.order)
│   │   ├── scoring.ts         # 축 합계·동점 확인·유형 판정·표시 비율
│   │   └── index.ts           # export
│   ├── src/chatbot/           # 프레임워크 무관 챗봇 로직 (순수 TS) → @repo/core/chatbot (서버 전용)
│   │   ├── types.ts           # 공통 타입
│   │   ├── buildPrompt.ts     # 페르소나+프로필+이력 → OpenAI 메시지 조립 (순수 함수)
│   │   ├── safety.ts          # 위기 키워드 감지·상담 자원 안내 (순수 함수) → @repo/core/chatbot/safety
│   │   ├── providerChain.ts   # 제공자 호출 (한 번에 받기 · 스트리밍, 폴백 체인)
│   │   └── index.ts           # getAdvice() · prepareAdvice() · streamAdvice() + 데이터 로딩
│   ├── src/sse.ts             # SSE 읽기 (서버 · 브라우저 공용) → @repo/core/sse
│   └── test/                  # bun test — 채점 골든 케이스(golden/), 문항 순서, 데이터 무결성, 위기 키워드, SSE 읽기, 스트리밍(가짜 제공자)
├── deploy/                    # 맥미니 실행 구성(3단계): 배포 · 되돌리기 스크립트, launchd 서비스 등록, 운영 문서(README.md)
├── scripts/
│   ├── check_report_copy.py   # 리포트 카피 검사 (python3, 의존성 없음)
│   ├── check_chat_replies.py  # 상담 답변 자동 점검·평가 결과 채점 (python3, 의존성 없음)
│   ├── run_chat_eval.ts       # 상담 평가 실행: 프롬프트 묶음·Claude/Codex CLI·연결 명령 (bun)
│   ├── eval_bridge_openai.py  # 평가용 연결 명령: OpenAI 호환 API(Cloudflare · Google AI Studio 등) 호출
│   └── summarize_eval_calls.py # 평가 호출 기록(응답 시간·토큰) 요약
├── evals/
│   └── chatbot/               # 상담 평가 세트·절차 원본 (README.md, scenarios.json, rubric.json, results/, rendered/는 자동 생성)
├── docs/
│   ├── plan/                  # 기획 문서 (overview, architecture, stage1_plan, chatbot_spec, chatbot_eval_plan, report_spec, copy_tone_guide, user_flow_spec, 평가 계획들)
│   └── design/                # 디자인 기준 (design_spec, type_naming, tokens.json, 시안, SVG 에셋)
├── .agents/
│   └── skills/                # chat-eval(상담 평가) · dev-flow(개발 흐름) · dev-standards(작업 기준) · review-rubric(검토 기준) — Codex·Antigravity가 읽음
└── .claude/
    ├── settings.json          # 공유 설정 (서브에이전트 기본 모델)
    ├── agents/
    │   ├── mbti-psychologist.md  # 콘텐츠 생성 전용 심리학자 에이전트(Dr. 김서연)
    │   └── dev-orchestrator.md · change-reviewer.md · screen-checker.md  # 개발 흐름의 구현 · 읽기 전용 검토 · 화면 확인
    └── skills/                # 위 스킬 폴더로 가는 링크 (Claude Code가 읽음)
```

---

## 🤖 AI 챗봇 아키텍처

검사로 **판별된 유형**의 프로필을 컨텍스트로 주입하여, **주제별 페르소나**가 조언하는 구조입니다.

### 주제별 페르소나
| id | 페르소나 | 담당 범위 | 주입 데이터 |
|----|----------|------|-------------|
| `career` | 지온 (커리어 멘토) | 진로·직무·이직, 직장·학교 인간관계, 사회생활 팁 | `careers`, `strengths`, `socialTips`, `cognitiveStack`, `coreTraits` |
| `relationship` | 하랑 (관계 상담사) | 연애, 우정·가족 등 사적 관계 | `relationships`, `strengths`, `coreTraits` (+ `compatibility.json`) |
| `growth` | 다온 (자기계발 코치) | 성장 습관, 미루기, 자존감, 번아웃 회복 | `growthAdvice`, `weaknesses`, `strengths`, `cognitiveStack`, `coreTraits` |

모든 페르소나는 다음을 공통으로 따릅니다. 자세한 내용은 [`docs/plan/chatbot_spec.md`](docs/plan/chatbot_spec.md)를 참조하세요.
- **응답 구조**: 인정(사용자가 말한 것을 구체적으로 알아봐 줌) → 탐색(사정을 모르면 질문 하나, 원인 단정 없음) → 격려(유형 강점에 근거한 작은 제안) → 안전(위기 신호 시에만)
- **대화 이어 가기**: 제안 거절·해석 반박·같은 고민 반복·"그냥 들어 줘"에 대응하는 규칙. 유형 설명은 고민과 이어질 때 한 번
- **말투**: 해요체 통일, "당신" 호칭 없음. 캐릭터별 듣는 방식(지온 정리·하랑 경청과 통역·다온 작은 성취와 회복)·어조·길이·이모지 규칙과 예시 대화
- **금지선**: 공통 가드레일 12개(한국어, 상표 회피, 유형 동등성, 진단 아님, toxic positivity 금지, 미성년 고려, 외모 평가 금지 등) + 캐릭터별 금지선
- **위기 대응**: 일반/주의/위기 3단계, 상담 자원(109, 1577-0199, 1388, 1366, 112/119) 안내
- **코드 안전망**: 사용자 메시지에서 자해·자살 직접 표현을 감지하면 프롬프트에 주의 지시를 덧붙이고 `result.safety`로 알립니다. 모든 AI 제공자가 실패해도 고정 안내 문구를 반환합니다.

### AI 제공자
실제 사용자 상담은 입력을 학습에 쓰지 않는 **Cloudflare Workers AI(Gemma 4 26B, 생각 끔)** 하나로만 합니다(`data/ai-providers.json` v2.0.0, `docs/plan/architecture.md` §3 원칙 5). 폴백은 없고, 제공자를 더하려면 먼저 상담 평가를 통과해야 합니다. 제공자가 답하지 못해도 위기 메시지에는 고정 안내가 나갑니다.

웹과 앱은 API 서버의 `POST /api/v1/chat`(SSE 스트리밍, 계약은 `apps/api/openapi.json`)으로 상담합니다. 실제 모델 호출 확인은 `bun apps/api/scripts/check_live_chat.ts`.

### 사용 예시 (서버 안에서 한 번에 받기)
```ts
import { getAdvice, listStarterQuestions } from "@repo/core/chatbot"; // 서버에서만

// 검사 결과(typeCode)와 사용자 질문으로 조언 생성
const res = await getAdvice({
  personaId: "growth",          // "growth" | "relationship" | "career"
  typeCode: "INTJ",             // 검사로 판별된 유형
  userMessage: "요즘 자꾸 미뤄요",
  // history: [...],            // 이전 대화(선택)
  // partnerTypeCode: "ENFP",   // relationship 페르소나용 상대 유형(선택)
});
console.log(res.content, "via", res.providerId);
// 위기 키워드 감지 시: 모델 응답과 별개로 고정 위기 안내 UI를 띄운다
if (res.safety?.crisis) showCrisisCard(res.safety.resources);

// 페르소나 진입 시 추천 질문
const starters = await listStarterQuestions("career");
```

---

## 🗺️ 향후 방향 (로드맵)

시스템 구조와 단계는 [`docs/plan/architecture.md`](docs/plan/architecture.md)가 기준입니다. 웹·API 서버를 **맥미니 홈서버**에서 **Cloudflare Tunnel**로 운영합니다.

| 단계 | 내용 | 상태 |
|------|------|------|
| **1단계 · 웹 검사·리포트** | 모노레포 뼈대(`apps/web`, `packages/core`) + Next.js(TypeScript/Tailwind), 디자인 토큰·글꼴·공통 부품, 랜딩, 60문항 검사, 결과 리포트·공유. API 없이 동작 | 구현 완료 · 검토 대기 (1-1 ~ 1-6, `docs/plan/stage1_plan.md`) |
| **2단계 · API 서버 + 상담** | `apps/api`(Hono · bun, `/v1` + OpenAPI), `/v1/chat` 스트리밍, 사용 한도, 봇 차단(Turnstile), 채팅 UI | 2-1 ~ 2-7 완료 · 검토 대기. Tunnel 스트리밍 확인은 3단계로 넘김 (`docs/plan/stage2_plan.md`) |
| **3단계 · 맥미니 서버 + 출시 준비** | 도메인·Cloudflare Tunnel·실행 방식·감시, 분석, 접근성·SEO·성능, `/privacy`·법률 검토 | 3-1(실행 구성) · 3-3(검색 · 공유 미리보기 · 보안 머리) · 3-4(분석 횟수) 구현 완료, 3-5(개인정보 안내) 초안 · 3-7(운영 문서 · 점검 도구) 완료. 3-1의 운영 등록 · 3-5의 법률 검토 · 3-7의 감시 계정은 사용자 몫, 3-2 · 3-6 · 3-8은 도메인 대기 (`docs/plan/stage3_plan.md`) |
| **4~6단계 · 앱(KMP) · 커뮤니티 · 유료** | 1~3단계가 모두 끝난 뒤 계획. 그 전까지는 넘어가기 쉽게 만드는 규칙만 지킨다(architecture.md §6) | 1~3단계 뒤 |

---

## ⚙️ 로컬 설정 메모

- **git**: GitHub [insungson/mbti_-consultant](https://github.com/insungson/mbti_-consultant) (`main`, SSH 원격)
- **개발 도구**: [bun](https://bun.sh)(1.5 이상), python3
  ```
  bun install          # 처음 한 번
  bun run dev          # 웹 개발 서버 (http://localhost:3000)
  bun run dev:api      # API 개발 서버 (http://127.0.0.1:8787/api/v1/health). 웹 개발 서버가 /api/* 를 여기로 넘긴다
  bun run openapi      # API 계약 문서(apps/api/openapi.json)를 코드에서 다시 만든다
  bun run chat-display # 상담 화면용 데이터(data/chat-display.json)를 프롬프트 파일에서 다시 만든다
  bun apps/api/scripts/check_live_chat.ts   # 실제 모델을 네 번 불러 확인 (Cloudflare 사용량이 든다)
  bun run build        # 웹 빌드 (모든 경로가 정적으로 나와야 한다)
  bun test             # 채점 골든 케이스 · 문항 순서 · 데이터 무결성 · 토큰 · 꽃 파일 · 기기 저장
  bun run check        # 타입 검사 + 린트 + 테스트 + 리포트 카피 점검 + 상담 예시 점검
  bun run gate         # 같은 단계를 하나씩 돌려 짧은 요약만 (웹에 닿는 변경이면 빌드까지). 전체 출력은 .gate/
  bun run --cwd apps/web screen all   # 화면 확인: 빌드본을 띄워 검사 흐름 · 화면 점검 · 상담 화면을 눌러 본다 (macOS · Chrome)
  ```
- **AI API 키**: `.env.local`에 둡니다(커밋 금지). 상담 평가와 API 서버가 씁니다(API 서버는 Cloudflare 키 둘이 없으면 이름을 알리고 멈춥니다). 개발에서는 `SESSION_SECRET` · `TURNSTILE_SECRET_KEY`가 없어도 뜨고(시작할 때 알림), 운영(`NODE_ENV=production`)에서는 둘 다 있어야 합니다.
  ```
  CLOUDFLARE_ACCOUNT_ID=...   # Cloudflare Workers AI — 서비스 상담 모델(Gemma 4 26B), 채택 전 확인 평가
  CLOUDFLARE_API_TOKEN=...
  GEMINI_API_KEY=...          # Google AI Studio — 프롬프트 다듬기 평가 전용 (실제 사용자 상담에는 쓰지 않음)
  ```
  > 키는 **서버 측에서만** 사용하세요(브라우저 노출 금지). 사용법은 `evals/chatbot/README.md`, 역할 구분은 `docs/plan/prompt_tuning_workflow.md` §0.

---

## 📝 콘텐츠 생성

데이터/콘텐츠는 커스텀 에이전트 **`mbti-psychologist`**(임상심리학자 Dr. 김서연 페르소나)로 생성하여 심리학적 타당성과 톤 일관성을 유지합니다. 자세한 원칙은 `CLAUDE.md`와 `.claude/agents/mbti-psychologist.md` 참조.
