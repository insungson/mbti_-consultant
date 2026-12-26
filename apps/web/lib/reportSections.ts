// 리포트의 섹션 순서 · 제목 · 상담 연결 · 칩 내비 (data/report-sections.json). 브라우저에서도 쓴다.
import { COUNSELORS, fill, reportSections, type Counselor, type PersonaId } from "./content";

/** 리포트가 그리는 섹션. data/report-sections.json 의 sections 와 순서까지 같아야 한다(테스트가 확인한다) */
export const REPORT_SECTION_IDS = [
  "mirror",
  "axes",
  "population",
  "strengths",
  "weaknesses",
  "careers",
  "romantic",
  "compatPreview",
  "socialTips",
  "famousPeople",
  "growth",
  "finalCta",
  "moreInfo",
] as const;

export type ReportSectionId = (typeof REPORT_SECTION_IDS)[number];

export interface SectionCta {
  personaId: PersonaId;
  title: string;
  /** 상담사의 추천 질문 번호. 상담 주소에 실어 보낸다(`?starter=`, lib/chatEntry.ts) */
  starterIndex: number;
}

export interface SectionMeta {
  id: ReportSectionId;
  title: string;
  subTitles?: Record<string, string>;
  cta?: SectionCta;
  notice?: keyof typeof reportSections.notices;
  collapsed?: boolean;
}

const SECTIONS = reportSections.sections as unknown as SectionMeta[];

export function sectionMeta(id: ReportSectionId): SectionMeta {
  const meta = SECTIONS.find((section) => section.id === id);
  if (!meta) throw new Error(`report-sections.json 에 없는 섹션: ${id}`);
  return meta;
}

export function subTitle(id: ReportSectionId, key: string): string {
  const title = sectionMeta(id).subTitles?.[key];
  if (!title) throw new Error(`report-sections.json 에 없는 소제목: ${id}.${key}`);
  return title;
}

export interface Chip {
  id: string;
  label: string;
  sections: ReportSectionId[];
}

/** 스크롤하면 위에 붙는 섹션 칩 (design_spec §5.5) */
export const CHIP_NAV = reportSections.chipNav as unknown as { label: string; chips: Chip[] };

export function counselorOf(personaId: PersonaId): Counselor {
  const counselor = COUNSELORS.find((c) => c.id === personaId);
  if (!counselor) throw new Error(`알 수 없는 상담사: ${personaId}`);
  return counselor;
}

/** "지온에게 물어보기" */
export function ctaButtonLabel(personaId: PersonaId): string {
  return fill(reportSections.ctaButtonTemplate, { personaName: counselorOf(personaId).name });
}
