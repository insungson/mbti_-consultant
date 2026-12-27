# docs/design — 디자인 시안 (마음 정원, 1차 확정)

2026-10-30에 2라운드 시안을 1차 확정했다. 개발(Next.js 구현, 데이터 수정)은 이 폴더를 기준으로 진행한다.

## 파일

| 파일 | 내용 |
|---|---|
| `design_spec.md` | **먼저 읽기.** 결정 기록 · 세계관 · 캐릭터 · 공통 규칙 · 화면 8종 상세 · 새 문구 · 남은 화면 |
| `type_naming.md` | 16유형 → 16가지 꽃 · 네 계절 정원 매핑, 기준, 데이터 반영 목록 |
| `tokens.json` | 색 · 계절 색 · 글꼴 · 글자 크기 · 모서리 · 크기 토큰 |
| `mockups/round2/*.png` | 시안 이미지 (보드 5장) |
| `mockups/round2/*.html` | 시안 마크업. 브라우저로 바로 열림. 구현 참고용(그대로 복사해 쓰는 코드는 아님) |
| `mockups/round3/*` | 3라운드 시안(화면 구현 단계에서 새로 필요한 화면). **검토 대기** — `01-landing-states`: 랜딩의 처음 · 검사 진행 중 · 결과 있음 · 확인 창 / `02-test-states`: 검사의 다시 왔을 때 · 문항 변경 안내 · 동점 추가 질문 / `03-report-states`: 유형 목록 · 공개 유형 페이지 · 리포트 섹션(만든 화면을 찍은 것이라 이미지만 있다) / `04-chat-entry`: 상담에 들어올 때의 유형 게이트 · 유형 고르기 창 · 첫 진입 안내(만 14세 확인) · 만 14세 미만 화면(2026-12-27, 만든 화면은 이 시안과 같다) / `05-chat-states`: 대화 화면의 상태 — 위기 안내 카드가 뜬 대화 · [도움받을 곳] 창 · 연결 실패 · 오늘 몫을 다 씀 · [상담사 바꾸기] 창(2026-12-27, 만든 화면은 입력창 글자만 16px로 다르다) |
| `mockups/round3/06-share-preview.{html,png}` · `assets/og/*.png` · `assets/icons/*.png` | 공유 미리보기 그림 17장(기본 + 유형 16, 1200×630)과 홈 화면 아이콘. **검토 대기** (2026-12-27). `apps/web/scripts/build_share_images.ts`가 토큰 · 꽃 그림 · 새싹 그림으로 만든다. 문구는 `data/flow-copy.json` · `data/flowers.json` 그대로다. 탭 아이콘은 `apps/web/app/icon.svg` · `favicon.ico` · `apple-icon.png` |
| `mockups/round3/07-privacy.png` | 개인정보 안내 화면(구현본을 찍은 것). **검토 대기** (2026-12-27). 글은 `data/privacy.json`, 근거는 `docs/plan/privacy_review.md` |
| `assets/flowers/*.svg` | 16가지 꽃 아이콘 (80×80, 파일명 `{CODE}-{slug}.svg`) |
| `assets/characters/*.svg` | 움 · 지온 · 하랑 · 다온 스케치 (120×120) |
| `assets/scenes/*.svg` | 장면 그림 — `garden.svg`: 랜딩 히어로의 정원 (350×132), `bud.svg`: 결과 정리 중의 꽃봉오리 (80×80, 열리는 움직임 포함) |

### 시안 보드

| 이미지 | 내용 |
|---|---|
| `01-design-system.png` | 디자인 기준: 세계관 요약 · 캐릭터 · 색 · 계절 색 · 글꼴 · 기본 부품 |
| `02-16-flowers.png` | 16가지 꽃, 네 계절 정원 |
| `03-landing-test-loading.png` | 랜딩 · 검사 진행 · 결과 정리 중 |
| `04-report-share.png` | 리포트 첫 화면 · 리포트 상세(일할 때의 나) · 공유 카드 9:16 |
| `05-counselor-chat.png` | 상담사 선택 · 상담(하랑) |

## 원본 캔버스

Claude 디자인 캔버스 '세계관 시안 1차' — https://claude.ai/artifact/XQ5p7qq3qa5ofFvQ6zbm4H (비공개, 소유자만 열람)
- 페이지 '2라운드 · 마음 정원': 이 폴더의 시안 원본
- 페이지 '3라운드 · 화면 구현': `mockups/round3`의 원본 (2026-12-25~)
- 페이지 '1차 시안': A 마음 찻집 · B 별빛 관측소 · C 마음 정원 · D 마음 우체국 비교, 일본·미국 서비스 레퍼런스 10곳

## 구현할 때 주의

1. 문구는 `data/*.json`이 원본이다. 시안 속 문구와 다르면 데이터를 따른다. 시안에서 새로 쓴 문구는 `design_spec.md` §6.
2. 전역 `word-break: keep-all` (시안 HTML에는 빠져 있음).
3. 16유형 꽃 이름은 **초안**. 확정 전에는 데이터의 별칭(nickname)을 바꾸지 않는다 (`type_naming.md` §4~5).
4. 캐릭터 SVG는 스케치. 최종 일러스트가 나오면 같은 파일명으로 교체한다.
5. 진행 순서: user_flow_spec §14대로 랜딩 → 검사 → 리포트 → 상담, 한 화면씩.
