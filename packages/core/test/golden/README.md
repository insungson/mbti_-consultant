# 채점 골든 케이스

`assessment-cases.json`은 "이 응답이면 이 결과"를 적어 둔 기준 파일이다.
구현 언어와 무관하게 같은 결과가 나와야 한다. 지금은 `packages/core`(TypeScript)가, 4단계에는 앱(Kotlin)이 이 파일과 맞춰 본다.

- 규칙의 근거: `docs/plan/user_flow_spec.md` §6, `data/scoring.json`
- 실행: 저장소 루트에서 `bun test`

## 형식

| 키 | 내용 |
|---|---|
| `_meta.questionsVersion` · `scoringVersion` | 이 파일을 만들 때의 `data/questions.json` · `data/scoring.json` 버전 |
| `_meta.completedAt` | 모든 케이스에 넣는 고정 시각 |
| `resolveResult[]` | `answers`(문항 id → 1~7), `tieBreaks`(동점 축 → 고른 극, 선택), 그리고 `expected`(결과 객체) 또는 `expectedError`(오류 종류) |
| `selfSelected[]` | 유형 직접 선택. `typeCode` → `expected` 또는 `expectedError` |
| `displayRatio[]` | 강도(%) → 스펙트럼 표시 비율 |

오류 종류: `tiebreak-missing` · `tiebreak-invalid` · `answer-missing` · `answer-invalid` · `type-invalid`

## 반올림

- 강도 = |합계| ÷ 45 × 100 을 반올림한다. 합계가 정수라 정확히 .5가 되는 경우는 없다.
- 표시 비율 = 50 + 강도 ÷ 2 를 반올림한다. 강도가 홀수면 .5가 되고 **올린다**(강도 7 → 54 : 46). 다른 언어로 옮길 때 짝수 쪽으로 반올림하는 함수를 쓰지 않는다.

## 고칠 때

- 기대값은 구현을 돌려서 얻은 값이 아니라, 규칙 문서대로 **따로 계산한 값**이다. 구현 결과를 그대로 붙여 넣어 고치지 않는다.
- `data/questions.json`이나 `data/scoring.json`의 버전이 바뀌면 첫 테스트가 실패한다. 바뀐 규칙으로 기대값을 다시 계산하고 `_meta`의 버전을 함께 올린다.
- 케이스는 지우지 않고 더한다.
