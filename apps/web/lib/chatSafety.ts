// 브라우저 쪽 위기 안전망과 상담 자원 (docs/plan/stage2_plan.md P4, user_flow_spec.md §10.3 · §10.5)
// 위기 감지는 서버가 원본이다. 브라우저는 같은 함수 · 같은 키워드로 한 번 더 본다:
// 서버에 닿지 못했을 때(오프라인 · 서버 멈춤 · 한도 초과)에도 위기 안내 카드가 떠야 하기 때문이다.
// 순수 모듈이다. 키워드와 자원은 화면이 속성으로 받아 넘긴다(lib/chatDisplay.ts).
import { detectCrisis } from "@repo/core/chatbot/safety";

export interface ResourceAction {
  /** tel 또는 sms */
  type: string;
  value: string;
  label: string;
}

/** 상담 자원 한 곳. API 의 CrisisResource · data/chat-display.json 과 같은 모양 */
export interface CrisisResource {
  name: string;
  contact: string;
  use: string;
  audience?: string;
  hours?: string;
  actions?: ResourceAction[];
}

export interface LocalSafety {
  keywords: readonly string[];
  resources: readonly CrisisResource[];
}

/** 메시지에 위기 키워드가 있는지 (서버와 같은 감지) */
export function hasCrisisKeyword(text: string, keywords: readonly string[]): boolean {
  return detectCrisis(text, [...keywords]).length > 0;
}

/** 누르면 바로 연결되는 주소. 전화 · 문자이고 숫자뿐일 때만 만든다 */
export function actionHref(action: ResourceAction): string | null {
  if ((action.type !== "tel" && action.type !== "sms") || !/^[0-9]{2,15}$/.test(action.value)) return null;
  return `${action.type}:${action.value}`;
}

/**
 * 연결 버튼에 적을 글: "전화 109" · "전화 1577-0199" · "112 경찰".
 * 번호는 자원의 안내 글(contact)에 적힌 모양을 따른다(줄표 포함). 라벨에 이미 번호가 있으면 라벨만 쓴다.
 */
export function actionText(resource: Pick<CrisisResource, "contact">, action: ResourceAction): string {
  if (/[0-9]/.test(action.label)) return action.label;
  const written = (resource.contact.match(/[0-9][0-9-]*/g) ?? []).find(
    (token) => token.replaceAll("-", "") === action.value,
  );
  return `${action.label} ${written ?? action.value}`;
}

/**
 * 버튼으로는 전할 수 없는 안내가 연락처 글에 있으면 그 글을 돌려준다 (예: 카카오톡 채널 이름).
 * 버튼이 이미 다 말한 경우(번호뿐이거나 라벨에 있는 말뿐)는 null.
 */
export function contactNote(resource: Pick<CrisisResource, "contact" | "actions">): string | null {
  const labels = (resource.actions ?? []).map((action) => action.label).join(" ");
  const words = resource.contact.match(/[가-힣A-Za-z]+/g) ?? [];
  return words.some((word) => !labels.includes(word)) ? resource.contact : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const optionalText = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);

/** 서버가 준 자원 목록을 읽는다. 모양이 다른 항목은 버린다 */
export function readResources(value: unknown): CrisisResource[] {
  if (!Array.isArray(value)) return [];
  const resources: CrisisResource[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.name !== "string" || typeof item.contact !== "string") continue;
    const actions = Array.isArray(item.actions)
      ? item.actions.flatMap((action): ResourceAction[] =>
          isRecord(action) &&
          typeof action.type === "string" &&
          typeof action.value === "string" &&
          typeof action.label === "string"
            ? [{ type: action.type, value: action.value, label: action.label }]
            : [],
        )
      : undefined;
    const audience = optionalText(item.audience);
    const hours = optionalText(item.hours);
    resources.push({
      name: item.name,
      contact: item.contact,
      use: optionalText(item.use) ?? "",
      ...(audience !== undefined && { audience }),
      ...(hours !== undefined && { hours }),
      ...(actions !== undefined && { actions }),
    });
  }
  return resources;
}
