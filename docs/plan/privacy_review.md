# 개인정보 안내 — 사실 확인표 · 법률 검토 자료

> 상태: **초안 (법률 검토 전)** · 작성일: 2026-12-27 · 근거: `stage3_plan.md` 3-5 · P9
> 본문: `data/privacy.json` (화면 `/privacy`) · 이 문서는 그 본문을 **검토받기 위한 자료**다.

이 문서가 답하는 것은 "무엇이 어디에 남고 어디로 가는가"까지다. **그것이 법에 맞는지는 전문가가 판단한다**(§3의 질문). 검토 결과가 반영되기 전에는 일반 공개를 하지 않는다(`stage3_plan.md` 3-8).

---

## 1. 데이터가 흐르는 길 (한 장 요약)

| 무엇 | 어디서 생기나 | 어디로 가나 | 어디에 남나 | 얼마나 |
|---|---|---|---|---|
| 검사 답변(60문항) · 동점 질문 답 | 브라우저 | 어디에도 보내지 않는다(채점은 브라우저에서) | 기기(`localStorage`) | 결과가 나오면 지운다 |
| 검사 결과(유형 코드 · 축별 비율 · 검사한 때) | 브라우저 | 유형 코드만, 상담할 때 서버 → AI 제공자 | 기기 | 다시 검사하거나 사이트 데이터를 지울 때까지 |
| 상담 메시지와 이력(최근 12개) | 브라우저 | 서비스 서버 → Cloudflare Workers AI | 기기에만. 서버는 저장하지 않는다 | [대화 지우기]까지 |
| 상대 유형 코드(관계 상담) | 브라우저 | 서버 → AI 제공자 | 기기 | [대화 지우기]까지 |
| 만 14세 확인(고른 값 · 고른 때) | 브라우저 | 보내지 않는다(분석에는 "이상/미만" 횟수만) | 기기 | 사이트 데이터 삭제까지 |
| 익명 기기 번호(무작위 UUID) | 브라우저 | 상담 요청의 머리(`X-Device-Id`)로 서버에 | 기기. 서버에는 **날마다 다른 열쇠로 해시한 값과 횟수**만 | 서버: 그날이 지나면 지운다 |
| 접속 주소(IP) | 통신 | Cloudflare → 서버(`cf-connecting-ip`) | 서버에는 해시한 값과 횟수만(하루). 몰아 보내기 막는 용도로는 메모리에 1분 | 하루 / 1분 |
| 요청 기록(로그) | 서버 | — | 서버 파일: 시각 · 경로 · 상태 · 걸린 시간 · 상담사 id · 제공자 id · 토큰 수 · 프롬프트 버전 · 오류 종류(오류 코드 · 제공자 실패 · 걸린 한도 · 봇 확인을 막은 까닭 — 정해진 낱말뿐, 받은 주소나 글은 없다) | 14일 |
| 연결 프로그램(Tunnel)의 기록 | 서버(`cloudflared`) | — | 서버 파일(`tunnel.log`, Tunnel을 등록했을 때): Cloudflare와 연결이 붙고 끊긴 줄 · 오류 줄. 기본 수준(info)으로 돌려 요청마다의 줄은 찍지 않는다(2027-01-02 운영에서 확인: 화면 여러 번 · 상담 6번 동안 시작할 때의 연결 줄뿐이었다. 서버의 집 안 네트워크 주소가 시작 줄에 찍힌다 — 방문자 정보는 아니다). **오류가 났을 때의 줄에 요청 주소가 찍히는지는 아직 보지 못했다 → 오류 줄을 처음 볼 때 확인하고, 찍히면 `server-1` 문장을 같이 고친다** | 14일 |
| 분석 횟수 | 브라우저 → 서버 | — | 서버 파일: 날짜 · 이벤트 이름 · 정해진 값 → 횟수 | 기간을 정하지 않음(숫자뿐) |
| 봇 확인 신호(IP · TLS 지문 · 브라우저 정보) | 브라우저 | Cloudflare Turnstile(우리 서버를 거치지 않는다) | Cloudflare | Cloudflare의 정책에 따름 |
| 봇 확인 토큰 → 세션 토큰 | 브라우저 ↔ 서버 | 토큰만 Cloudflare의 확인 주소로(방문자 IP는 붙이지 않는다) | 세션 토큰은 브라우저 메모리(1시간), 서버는 저장하지 않는다(서명으로 확인) | 1시간 |

- 관여하는 회사: **Cloudflare 하나**다(사이트에 닿는 길 · 봇 확인 · 상담 모델). 그 밖의 회사로 가는 요청은 없다(브라우저 보안 정책으로 막아 두었다).
- 서버: 운영자가 직접 관리하는 컴퓨터 한 대(국내). 계정 · DB(회원 정보)가 없다.

---

## 2. 사실 확인표

본문(`data/privacy.json`)의 문장마다 근거를 짝짓는다. 문장의 이름(id)이 이 표에 모두 있는지는 테스트가 본다(`apps/web/test/privacy.test.ts`). **근거가 "문서"인 줄은 Cloudflare의 공식 문서를 2026-12-27에 읽은 것**이고, 코드로 확인할 수 없는 약속이다.

| 문장 | 내용 | 근거 | 남은 확인 |
|---|---|---|---|
| `summary-1` | 가입 없음, 이름 · 연락처 · 이메일을 받지 않음 | 로그인 · 가입 화면과 API가 없다(`apps/api/openapi.json`의 경로: `/health` · `/session` · `/chat` · `/events`) | — |
| `summary-2` | 답변 · 결과 · 대화는 기기에만 | `apps/web/lib/storage.ts` · `chatStorage.ts`, 서버에 저장하는 코드가 없다(`apps/api/src`의 파일 쓰기는 `usage.ts` · `events.ts`뿐) | — |
| `summary-3` | 상담 때만 대화가 서버를 거쳐 Cloudflare로, 서버에는 남기지 않음 | `apps/api/src/routes/chat.ts`, `data/ai-providers.json`(제공자 하나), `apps/api/test/log.test.ts` "본문 · 주소 · 쿼리 · 헤더에 넣은 표시 문자열이 로그에 없다" | — |
| `none-1` | 가입 · 로그인 없음, 이름 등을 묻지 않음 | 위와 같음. 입력 칸은 검사 응답(7점 척도)과 상담 메시지뿐 | — |
| `none-2` | 광고 · 추적용 외부 도구 없음 | `apps/web/lib/securityHeaders.ts`: 스크립트 · 틀은 우리 주소와 Turnstile뿐, 보내는 곳은 우리 주소뿐. `apps/web/test/site.test.ts` "밖에서 받는 스크립트 · 틀은 봇 확인(Turnstile)뿐이다". 브라우저 확인: 검사 흐름 동안 바깥 서버로 나간 요청 0건(`stage3_plan.md` 3-3) | Cloudflare Web Analytics를 켜면 이 문장과 CSP를 같이 고친다 |
| `none-3` | 우리는 쿠키를 만들지 않음. Cloudflare가 봇 차단용 쿠키를 둘 수 있음 | 웹 · API 코드에 쿠키를 쓰는 곳이 없다. 분석 요청은 `credentials: "omit"`(`apps/web/lib/track.ts`). 문서: Cloudflare Cookies — `__cf_bm`은 Bot Management · Bot Fight Mode를 쓰는 사이트에 놓인다 | **도메인을 붙인 뒤 실제 응답의 `Set-Cookie`를 본다(3-2).** 하나도 없으면 뒤 문장을 뺀다 |
| `device-progress` | 검사 중인 답변 | `storage.ts`의 `ptype.progress`. 결과 저장 직후 지움(`user_flow_spec.md` §11.1) | — |
| `device-result` | 검사 결과 | `ptype.result` | — |
| `device-chat` | 상담 대화(상담사별) | `ptype.chat.career` · `.relationship` · `.growth`. 끝난 주고받기만 넣는다(`apps/web/test/chatStorage.test.ts`) | — |
| `device-consent` | 만 14세 확인 | `ptype.chatConsent` | — |
| `device-id` | 익명 기기 번호 | `ptype.deviceId`(무작위 UUID). 쓰는 곳은 상담 요청의 `X-Device-Id`뿐 | — |
| `device-session` | 이 탭에서 검사 중 표시 | `sessionStorage`의 `ptype.testSession` | — |
| `device-all` | 사이트 데이터를 지우면 모두 없어짐 | 위 여섯 가지가 기기 저장의 전부다(`privacy.test.ts` "기기에 저장되는 것의 목록이 실제 저장 키와 같다") | — |
| `device-shared` | 같이 쓰는 기기에서는 다른 사람이 볼 수 있음 | 기기 저장에 잠금이 없다 | — |
| `test-1` | 답변을 서버로 보내지 않음, 채점은 브라우저 | `packages/core/src/assessment`를 브라우저에서 부른다. 브라우저 확인: 검사 → 리포트 동안 부른 API는 분석 이벤트뿐(`stage3_plan.md` 3-4). 분석 이벤트에는 응답 값이 없다(`packages/core/test/analytics.test.ts`) | — |
| `test-2` | 리포트는 미리 써 둔 글 | `data/profiles.json`을 유형마다 서버에서 그린다. 축별 비율만 기기의 값으로 그린다 | — |
| `test-3` | 공유 링크에는 유형 코드만 | `apps/web/components/report/ShareButton.tsx`: `typePath(typeCode)` | — |
| `chat-1` | 서버로 가는 것: 메시지 · 최근 이력 12개 · 유형 코드 · (있으면) 상대 유형 | `ChatRequestSchema`(`apps/api/src/routes/chat.ts`), `toHistory`(`apps/web/lib/chatStorage.ts`), 상대 유형은 관계 상담에서만(`ChatRoom.tsx`, 서버도 거절) | — |
| `chat-2` | 서버가 지침을 붙여 Workers AI로 보냄 | `packages/core/src/chatbot`(`buildMessages`), `data/ai-providers.json`: `cloudflare` 하나, 폴백 없음 | 제공자를 더하면 이 문장을 고친다 |
| `chat-3` | 서버는 대화를 저장하지 않고 로그에도 남기지 않음 | `apps/api/src/log.ts`(정해진 칸만, 문장은 통과하지 못한다), `log.test.ts`, 운영 구성 연습에서 표시 문자열 아홉 가지가 로그 · 카운터 · 실행 폴더에 0건(`stage3_plan.md` 3-1) | — |
| `chat-4` | Cloudflare는 학습에 쓰지 않고 처리 뒤 보관하지 않는다고 밝힘 | 문서: Workers AI "Data usage" — "does not use Customer Content processed by Workers AI to train AI models", "does not retain inputs or outputs after they are no longer needed to process the request"(AI Gateway의 로그 · 캐시를 켜면 예외 — 우리는 쓰지 않는다). 운영에 필요한 메타데이터는 남길 수 있다고 적혀 있다(내용은 아님) | 약관 원문(Cloudflare의 계약 · 개인정보 처리방침)은 읽지 않았다 → §3 질문 4 |
| `chat-5` | 미국 회사, 국외에서 처리될 수 있음 | Cloudflare, Inc.는 미국 회사다. **어느 나라에서 추론이 도는지는 문서에 없다**(그래서 "될 수 있어요"라고 썼다) | §3 질문 2 |
| `chat-6` | 알아볼 수 있는 정보를 적지 말라는 부탁 | 첫 진입 안내(`flow-copy.json`의 `chatNotice`)와 같은 말 | — |
| `server-1` | 요청 기록의 칸과 14일 | `apps/api/src/log.ts`의 칸 목록, `deploy/bin/rotate-logs.sh` + `deploy/config.sh`의 `PTYPE_LOG_DAYS`(수치는 테스트로 묶음) | — |
| `server-2` | 사용 횟수: 해시와 횟수만, 날마다 다른 값, 지난 날은 지움 | `apps/api/src/usage.ts`, `apps/api/test/usage.test.ts` "기기 id · IP 원본이 없고…" · "같은 기기도 날짜가 바뀌면 다른 값으로 적힌다" · "지난 날짜의 줄은 지운다" | 지난 줄은 날이 바뀐 뒤 **다음 상담 요청 때** 지워진다(요청이 없으면 그때까지 남는다) |
| `server-3` | 이용 통계는 날짜별 숫자만 | `apps/api/src/events.ts`, `apps/api/test/events.test.ts` "파일에는 날짜 · 이름 · 정해진 값 · 횟수만 있다" | 보관 기간을 정하지 않았다 → §3 질문 6 |
| `server-4` | 접속 주소를 해시해 1분 기억, 저장하지 않음 | `apps/api/src/server.ts`의 `ipKey` + `createBurstLimiter`(메모리), 세션 발급 · 분석 이벤트에 쓴다 | — |
| `bot-1` | 메시지를 보낼 때 Turnstile | `apps/web/lib/turnstile.ts`(필요할 때 스크립트를 받는다), `POST /session` | — |
| `bot-2` | Cloudflare가 IP · 브라우저 정보를 확인, 쓰임새 | 문서: Turnstile Privacy Addendum — "client IP address, TLS Fingerprint, User-Agent Header and Sitekey and associated origin", "not to identify, profile or target any individuals but solely to detect and block bots", 봇 탐지 개선에도 쓴다고 적혀 있다 | 이 처리에서 Cloudflare가 스스로 책임지는 자리(controller)라고 적은 부분이 있다 → §3 질문 4 |
| `bot-3` | 쓴 글은 확인에 쓰이지 않음 | 문서: Turnstile FAQ — "does not access, store, or transmit user communications, form entries, or other page inputs" | — |
| `bot-4` | 통과 표시 60분, 기기에 저장하지 않음 | `data/chat-limits.json`의 `session.ttlSeconds`, `apps/web/lib/chatApi.ts`(변수에만 둔다), 서버는 서명만 확인(`apps/api/src/session.ts`) | — |
| `network-1` | 모든 접속이 Cloudflare를 거침 | `architecture.md` §2(Tunnel), `deploy/README.md` | 3-2에서 실제로 연결한 뒤 다시 본다. Cloudflare가 요청 내용을 볼 수 있는 자리인지는 공식 문서에서 문장을 찾지 못했다 → §3 질문 4 |
| `minor-1` | 만 14세 이상만, 직접 고름, 서류를 받지 않음 | 첫 진입 안내의 두 버튼(`ChatEntry.tsx`) | §3 질문 1 |
| `minor-2` | 미만을 고르면 상담이 열리지 않고 서버로 가지 않음 | `apps/web/lib/chatEntry.ts`, `chatEntry.test.ts` "만 14세 미만 기기는 결과가 있든 없든 대화가 열리지 않는다", 브라우저 확인(`stage2_plan.md` 2-6) | 고른 값은 기기에만 있어서 사이트 데이터를 지우면 다시 고를 수 있다 → §3 질문 1 |
| `changes-1` | 바뀌면 날짜와 함께 알림 | `data/privacy.json`의 `updatedAt`이 화면에 뜬다 | 바뀐 내용을 따로 알릴 방법은 없다(연락처를 받지 않는다) |

---

## 3. 검토받을 질문

답은 전문가가 한다. 질문마다 지금의 구현을 한 줄로 붙였다.

1. **만 14세 기준과 확인 방식**
   - 지금: 상담에 처음 들어올 때 "만 14세 이상이에요 / 미만이에요"를 스스로 고른다. 증빙은 받지 않는다. 미만을 고르면 그 기기에서 상담이 열리지 않는다(브라우저 데이터를 지우면 다시 고를 수 있다).
   - 질문: 이 방식으로 충분한가? 검사 · 리포트(서버로 아무것도 보내지 않는다)는 나이와 상관없이 열어 두어도 되는가? 익명 기기 번호 · 분석 횟수가 만 14세 미만에게서도 생기는 것은 괜찮은가?
2. **대화 내용이 해외의 AI 서비스로 전달되는 것**
   - 지금: 상담 전 안내에서 "대화 내용이 외부 AI 서비스로 전달돼요"라고 알리고 버튼으로 확인받는다. 회사 이름(Cloudflare) · 나라는 `/privacy`에만 있다. 이름 · 연락처를 받지 않으므로 누구의 대화인지 우리는 알 수 없다.
   - 질문: 이 대화가 "개인정보"에 해당하는가(사용자가 스스로 적으면)? 국외 이전에 해당한다면 무엇을 어디에서 알리고 어떤 동의를 받아야 하는가? 상담 전 안내 화면에 회사 이름과 나라를 적어야 하는가?
3. **마음 건강에 관한 대화**
   - 지금: 고민 상담이라 우울 · 불안 · 자해 같은 이야기가 나올 수 있다. 서버에 저장하지 않고, 위기 표현이 보이면 상담 기관 안내를 띄운다.
   - 질문: 건강에 관한 민감한 정보를 "처리"하는 것에 해당하는가? 해당한다면 따로 받아야 하는 동의가 있는가?
4. **Cloudflare와의 관계**
   - 지금: Cloudflare가 세 자리에 있다 — 사이트에 닿는 길(접속 정보), 봇 확인(브라우저 신호), 상담 모델(대화 내용). 무료 · 셀프서비스 약관으로 쓴다.
   - 질문: 처리를 맡기는 것(위탁)으로 적어야 하는가, 제3자 제공인가? 따로 맺어야 하는 계약 문서가 있는가? "학습에 쓰지 않고 보관하지 않는다"를 우리 안내에 옮겨 적어도 되는가, 아니면 "Cloudflare의 설명에 따르면"으로 남겨야 하는가?
5. **처리방침의 형식**
   - 지금: 쉬운 말로 쓴 안내 한 화면이다. 법에서 정한 항목 이름을 따르지 않았다.
   - 질문: 법정 기재 항목(처리 목적 · 항목 · 보유 기간 · 위탁 · 정보주체의 권리 · 책임자 · 고지 의무 등)을 갖춘 문서가 따로 필요한가? 이름 · 연락처를 받지 않는 서비스도 책임자를 두어야 하는가?
6. **익명 기기 번호 · 접속 주소 · 분석 횟수**
   - 지금: 기기 번호와 IP는 하루 한도를 세는 데만 쓰고, 서버에는 날마다 다른 열쇠로 해시한 값과 횟수만 하루 남긴다. 분석은 날짜별 횟수뿐이고 보관 기간을 정하지 않았다. 동의를 따로 받지 않는다.
   - 질문: 해시한 값이 개인정보인가? 동의 없이 해도 되는 처리인가(서비스 제공에 필요한 범위)? 분석 횟수에 보관 기간을 정해야 하는가?
7. **"상담" · "상담사"라는 말과 면책 문구**
   - 지금: AI 캐릭터를 "상담사"라고 부르고, "전문 심리 상담이나 진단을 대신하지 않아요"를 상담 전 안내 · 화면 아래에 둔다.
   - 질문: 이 말을 써도 되는가? 면책 문구는 어디까지 효력이 있는가?
8. **위기 안내의 책임 범위**
   - 지금: 위기 표현이 보이면 상담 전화(109 등)를 안내하는 카드를 띄운다. 사람에게 알리거나 신고하지 않는다(누구인지 모른다).
   - 질문: 더 해야 하는 조치가 있는가? "안내했다"는 기록을 남겨야 하는가(지금은 횟수만 센다)?
9. **서비스 이름의 상표** — 가칭 '피어나'. 16가지 유형 이름(꽃 이름)과 "MBTI"를 쓰지 않는 표현 방식도 같이 본다.
10. **가정용 회선에서의 운영** — 통신사 약관(`stage3_plan.md` P10). 법률 검토와 별개로 사용자가 확인한다.

---

## 4. 사용자가 정할 것

| 항목 | 어디에 넣나 | 메모 |
|---|---|---|
| 운영자 이름(개인 · 상호) | `data/privacy.json`의 `contact.operator` | 비어 있는 동안 화면에 "문의" 칸이 없다 |
| 문의 이메일 | `contact.email` | 개인 주소 말고 서비스용 주소를 권한다(도메인을 사면 만들 수 있다). 공개 저장소에 올라간다 |
| 법률 검토를 맡길 곳 | — | 이 문서와 `/privacy` 화면을 같이 보낸다 |
| 검토 결과 반영 뒤 | `_meta.status`를 `reviewed`로 | 초안 알림이 사라지고 검색에 열린다. 운영자 · 이메일이 비어 있으면 테스트가 막는다 |

## 5. 고칠 때

- 코드나 운영 구성이 바뀌어 문장이 사실과 달라지면 **문장(`data/privacy.json`)과 이 표를 같이** 고치고 `_meta.updatedAt`을 바꾼다.
- 같이 봐야 하는 변경: 기기 저장 키를 더함 / 로그의 칸을 더함 / 제공자를 더하거나 바꿈 / 분석 이벤트를 더함 / 밖의 주소를 CSP에 더함 / 로그 보관 일수 · 세션 시간 · 이력 길이를 바꿈(수치는 자동으로 따라온다).
