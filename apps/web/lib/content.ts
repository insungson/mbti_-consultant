// 화면에 쓰는 콘텐츠 원본(data/*.json)을 읽는 한 곳. 화면 코드에는 문구를 직접 쓰지 않는다.
// 상담 프롬프트(data/chatbot-prompts.json)는 여기서 읽지 않는다 — 서버에만 둔다(docs/plan/architecture.md §3 원칙 3).
import counselorsJson from "@data/counselors.json";
import flowCopyJson from "@data/flow-copy.json";
import flowersJson from "@data/flowers.json";
import reportSectionsJson from "@data/report-sections.json";

export const flowCopy = flowCopyJson;
export const reportSections = reportSectionsJson;

export type Season = "spring" | "summer" | "autumn" | "winter";

export interface Flower {
  /** 꽃 이름 (초안: docs/design/type_naming.md) */
  name: string;
  nameJa: string;
  slug: string;
  season: Season;
  /** 우리 정원 꽃말 */
  line: string;
}

const flowers = flowersJson.flowers as Record<string, Flower>;
const seasons = flowersJson.seasons as Record<Season, { name: string; tagline: string }>;

/** 16유형 코드 (꽃 파일의 순서: 봄 → 여름 → 가을 → 겨울) */
export const TYPE_CODES = Object.keys(flowers);

export function isTypeCode(code: string): boolean {
  return Object.hasOwn(flowers, code);
}

/** 유형 코드의 꽃. 16유형 코드가 아니면 throw */
export function getFlower(typeCode: string): Flower {
  if (!isTypeCode(typeCode)) throw new Error(`알 수 없는 유형 코드: ${typeCode}`);
  return flowers[typeCode];
}

export function getSeason(season: Season): { name: string; tagline: string } {
  return seasons[season];
}

/** 꽃 아이콘 경로. scripts/prepare.ts 가 docs/design/assets/flowers 를 public/flowers 로 복사한다 */
export function flowerSrc(typeCode: string): string {
  return `/flowers/${typeCode}-${getFlower(typeCode).slug}.svg`;
}

export type CharacterId = "um" | "jion" | "harang" | "daon";

export function characterSrc(id: CharacterId): string {
  return `/characters/${id}.svg`;
}

/** 장면 그림 경로 (docs/design/assets/scenes → public/scenes) */
export function sceneSrc(name: "garden" | "bud"): string {
  return `/scenes/${name}.svg`;
}

export type PersonaId = "career" | "relationship" | "growth";

export interface Counselor {
  id: PersonaId;
  name: string;
  label: string;
  character: CharacterId;
}

/** 상담사 셋(화면 표시용, 보여 주는 순서대로). 원본과 맞는지는 테스트가 확인한다: data/counselors.json */
export const COUNSELORS: Counselor[] = (counselorsJson.order as PersonaId[]).map((id) => ({
  id,
  ...(counselorsJson.counselors[id] as Omit<Counselor, "id">),
}));

/** "{answered}문항까지" 같은 자리 표시를 채운다. 값이 없는 자리는 그대로 둔다 */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.hasOwn(values, key) ? String(values[key]) : match
  );
}
