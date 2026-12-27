// 분석 이벤트의 정의 한 곳 (docs/plan/user_flow_spec.md §12, stage3_plan.md P7 · 3-4).
// 웹은 여기 적힌 이름과 속성만 보내고, API 는 여기 적힌 값만 받아 횟수를 센다.
// 속성 값은 모두 "정해진 몇 가지 중 하나"다. 사람이 쓴 글이나 기기를 가리키는 값이 들어올 자리가 없다.
// 이 파일은 데이터 파일을 읽지 않는다(브라우저 묶음에 들어간다). 값이 데이터와 맞는지는 테스트가 본다.

const TYPE_CODES = [
  "INFJ", "INFP", "ENFJ", "ENFP", "ISTP", "ISFP", "ESTP", "ESFP",
  "INTJ", "INTP", "ENTJ", "ENTP", "ISTJ", "ISFJ", "ESTJ", "ESFJ",
] as const;
const PERSONA_IDS = ["career", "relationship", "growth"] as const;
/** 리포트 섹션 (data/report-sections.json 의 sections[].id) */
const SECTION_IDS = [
  "mirror", "axes", "population", "strengths", "weaknesses", "careers", "romantic",
  "compatPreview", "socialTips", "famousPeople", "growth", "finalCta", "moreInfo",
] as const;
/** 검사 쪽 번호 (60문항 ÷ 6문항) */
const TEST_PAGES = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"] as const;
/** 동점이 난 축의 개수 */
const TIE_AXES = ["1", "2", "3", "4"] as const;

/** 이벤트 이름 → 속성 이름 → 받을 수 있는 값. 이름과 값은 더하기만 한다(이미 센 것과 섞이지 않게) */
export const ANALYTICS_EVENTS = {
  test_start: {},
  test_page_reached: { page: TEST_PAGES },
  tiebreak_shown: { axes: TIE_AXES },
  test_complete: { typeCode: TYPE_CODES },
  type_self_selected: { typeCode: TYPE_CODES },
  report_section_view: { sectionId: SECTION_IDS },
  share_click: { method: ["share", "copy"] },
  chat_cta_click: { personaId: PERSONA_IDS, sectionId: SECTION_IDS },
  chat_consent: { ageGroup: ["14plus", "under14"] },
  chat_message_sent: { personaId: PERSONA_IDS },
  crisis_card_shown: {},
  chat_error: { kind: ["provider", "limit"] },
} as const satisfies Record<string, Record<string, readonly string[]>>;

export type AnalyticsEventName = keyof typeof ANALYTICS_EVENTS;

export const ANALYTICS_EVENT_NAMES = Object.keys(ANALYTICS_EVENTS) as [AnalyticsEventName, ...AnalyticsEventName[]];

/** 세어 둘 한 칸: 이벤트 이름과, 속성을 정해진 순서로 이은 글("personaId=career&sectionId=careers", 속성이 없으면 "") */
export interface AnalyticsCount {
  event: AnalyticsEventName;
  props: string;
}

function isEventName(value: unknown): value is AnalyticsEventName {
  return typeof value === "string" && Object.hasOwn(ANALYTICS_EVENTS, value);
}

/**
 * 받은 이벤트가 정의와 정확히 맞으면 세어 둘 칸으로 바꾼다. 하나라도 어긋나면 null 이다:
 * 모르는 이름, 빠졌거나 남는 속성, 목록에 없는 값. 숫자는 정수만 받아 글로 바꾼다.
 */
export function toAnalyticsCount(event: unknown, props: unknown): AnalyticsCount | null {
  if (!isEventName(event)) return null;
  const spec: Record<string, readonly string[]> = ANALYTICS_EVENTS[event];
  const given = props === undefined || props === null ? {} : props;
  if (typeof given !== "object" || Array.isArray(given)) return null;
  const entries = given as Record<string, unknown>;
  const names = Object.keys(spec);
  if (Object.keys(entries).length !== names.length) return null;

  const parts: string[] = [];
  for (const name of names) {
    if (!Object.hasOwn(entries, name)) return null;
    const raw = entries[name];
    const value = typeof raw === "number" && Number.isInteger(raw) ? String(raw) : raw;
    if (typeof value !== "string" || !spec[name]!.includes(value)) return null;
    parts.push(`${name}=${value}`);
  }
  return { event, props: parts.join("&") };
}

/** 세어 둘 수 있는 칸을 모두 늘어놓는다(카운터에 생길 수 있는 줄의 전부) */
export function allAnalyticsCounts(): AnalyticsCount[] {
  const out: AnalyticsCount[] = [];
  for (const event of ANALYTICS_EVENT_NAMES) {
    const spec: Record<string, readonly string[]> = ANALYTICS_EVENTS[event];
    let combos: string[][] = [[]];
    for (const [name, values] of Object.entries(spec)) {
      combos = combos.flatMap((combo) => values.map((value) => [...combo, `${name}=${value}`]));
    }
    for (const combo of combos) out.push({ event, props: combo.join("&") });
  }
  return out;
}
