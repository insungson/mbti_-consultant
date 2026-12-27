// 개인정보 안내(/privacy) 본문을 읽는 한 곳 (data/privacy.json, stage3_plan.md 3-5). 서버 컴포넌트에서만 읽는다.
// 문장 속의 수치와 버튼 이름은 다른 데이터 파일에서 채운다(한도나 문구가 바뀌어도 안내가 어긋나지 않게).
import chatLimitsJson from "@data/chat-limits.json";
import privacyJson from "@data/privacy.json";
import { fill, flowCopy } from "./content";

export interface PrivacyItem {
  /** 사실 확인표(docs/plan/privacy_review.md)와 짝짓는 이름 */
  id: string;
  text: string;
}

export interface PrivacyEntry {
  id: string;
  /** 기기 저장소의 키 (화면에는 보이지 않는다) */
  storageKey: string;
  what: string;
  why: string;
  remove: string;
}

export interface PrivacySection {
  id: string;
  title: string;
  lead?: string;
  entries?: PrivacyEntry[];
  items: PrivacyItem[];
}

const VALUES = {
  historyMax: chatLimitsJson.history.maxMessages,
  sessionMinutes: Math.round(chatLimitsJson.session.ttlSeconds / 60),
  logDays: privacyJson.facts.logRetentionDays,
  restart: flowCopy.landing.restartButton,
  retake: flowCopy.result.retakeButton,
  clear: flowCopy.chat.clearButton,
  share: flowCopy.share.button,
};
const text = (template: string) => fill(template, VALUES);
const items = (list: PrivacyItem[]): PrivacyItem[] => list.map((item) => ({ id: item.id, text: text(item.text) }));

const [year, month, day] = privacyJson._meta.updatedAt.split("-").map(Number);

export const privacy = {
  /** draft: 법률 검토 전 / reviewed: 검토 결과를 반영함 */
  reviewed: privacyJson._meta.status === "reviewed",
  title: privacyJson.title,
  updated: fill(privacyJson.updatedLabel, { date: `${year}년 ${month}월 ${day}일` }),
  draftNotice: privacyJson.draftNotice,
  summary: { title: privacyJson.summary.title, items: items(privacyJson.summary.items) },
  sections: (privacyJson.sections as PrivacySection[]).map((section) => ({
    id: section.id,
    title: section.title,
    lead: section.lead,
    entries: section.entries?.map((entry) => ({ ...entry, why: text(entry.why), remove: text(entry.remove) })),
    items: items(section.items),
  })),
  /** 운영자 · 이메일이 정해지기 전에는 null (화면에 싣지 않는다) */
  contact:
    privacyJson.contact.operator && privacyJson.contact.email
      ? privacyJson.contact
      : null,
  homeButton: privacyJson.homeButton,
};
