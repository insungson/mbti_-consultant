// 상담에 들어올 때의 판단: 어느 화면을 보여 줄지, 주소에 실린 값을 어떻게 읽을지. 순수 함수(테스트 대상).
// 근거: docs/plan/user_flow_spec.md §8 · §9, docs/plan/stage2_plan.md P12
import type { AgeGroup } from "./chatStorage";
import { PARTNER_PERSONA } from "./chatStorage";
import { isTypeCode, type PersonaId } from "./content";

export type EntryStage =
  /** 기기에 저장된 값을 아직 읽지 않았다(서버 렌더링 · 첫 하이드레이션). 아무것도 판단하지 않는다 */
  | "loading"
  /** 만 14세 미만을 고른 기기. 들어올 때마다 같은 화면이고 대화는 열리지 않는다 */
  | "under14"
  /** 결과가 없다. 검사하거나 유형을 고르게 한다 */
  | "typeGate"
  /** 첫 진입 안내 (기기당 한 번) */
  | "notice"
  | "chat";

/**
 * 상담사 주소로 들어왔을 때 보여 줄 화면.
 * 만 14세 미만 확인이 가장 먼저다 — 유형이 없어도, 유형을 고른 뒤에도 대화로 이어지지 않는다.
 */
export function entryStage({
  ready,
  ageGroup,
  hasResult,
}: {
  ready: boolean;
  ageGroup: AgeGroup | null;
  hasResult: boolean;
}): EntryStage {
  if (!ready) return "loading";
  if (ageGroup === "under14") return "under14";
  if (!hasResult) return "typeGate";
  if (ageGroup !== "14plus") return "notice";
  return "chat";
}

export interface EntryParams {
  /** 입력창에 채워 둘 추천 질문 번호. 없거나 범위를 벗어나면 null */
  starterIndex: number | null;
  /** 미리 정할 상대 유형. 하랑(관계 상담사) 대화에서만 읽는다 */
  partnerTypeCode: string | null;
}

/**
 * 주소 뒤에 실린 값(`?starter=2&partner=ENFJ`)을 읽는다. 정해진 모양이 아니면 없는 것으로 본다.
 * 주소에는 번호와 유형 코드만 싣는다(개인 내용 없음, P12).
 */
export function readEntryParams(
  params: { get(name: string): string | null },
  personaId: PersonaId,
  starterCount: number
): EntryParams {
  const starter = params.get("starter");
  const index = starter !== null && /^[0-9]$/.test(starter) ? Number(starter) : null;
  const partner = params.get("partner");
  return {
    starterIndex: index !== null && index < starterCount ? index : null,
    partnerTypeCode: personaId === PARTNER_PERSONA && partner !== null && isTypeCode(partner) ? partner : null,
  };
}

/** 상담사 대화 주소. 추천 질문 번호와 상대 유형은 있을 때만 붙인다 */
export function chatPath(
  personaId: PersonaId,
  { starterIndex, partnerTypeCode }: { starterIndex?: number; partnerTypeCode?: string } = {}
): string {
  const query = new URLSearchParams();
  if (starterIndex !== undefined) query.set("starter", String(starterIndex));
  if (partnerTypeCode !== undefined && personaId === PARTNER_PERSONA) query.set("partner", partnerTypeCode);
  const text = query.toString();
  return text ? `/chat/${personaId}?${text}` : `/chat/${personaId}`;
}

/** 상담 허브의 상담사 카드 한 장 (design_spec §5.7). 서버 컴포넌트가 만들어 속성으로 내려 준다 */
export interface HubCard {
  id: PersonaId;
  name: string;
  label: string;
  character: "um" | "jion" | "harang" | "daon";
  /** 담당 범위 한 줄 */
  summary: string;
  /** 추천 질문 하나 */
  starter: string;
}
