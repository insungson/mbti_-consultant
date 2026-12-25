// 리포트 한 유형분의 내용을 data/*.json 에서 모은다.
// 서버에서만 쓴다: "use client" 파일은 이 파일을 import 하지 않는다(타입은 import type 으로).
// profiles.json(190KB) 이 브라우저 묶음에 들어가면 안 된다 — 빌드 뒤 apps/web/scripts/check_client_bundle.ts 가 확인한다.
import compatibilityJson from "@data/compatibility.json";
import famousJson from "@data/famous-people.json";
import profilesJson from "@data/profiles.json";
import { TYPE_CODES, getFlower, isTypeCode, reportSections, type Flower } from "./content";

interface Profile {
  typeCode: string;
  cognitiveStack: string[];
  mirror: { headline: string; lines: string[] };
  introduction: string;
  strengths: { title: string; description: string }[];
  weaknesses: { title: string; description: string; recovery: string }[];
  careers: {
    workStyle: string[];
    recommended: { field: string; roles: string[]; reason: string }[];
    lessIdeal: { environment: string; reason: string }[];
  };
  relationships: { romantic: { style: string; advice: string } };
  compatPreview: { type: string; kind: "best" | "challenging"; line: string }[];
  socialTips: { scene: string; tip: string }[];
  growthMessage: string;
  growthAdvice: { area: string; tip: string }[];
  statistics: { populationPercentage: number };
}

type CompatLevel = keyof typeof reportSections.compatLevelLabels;

const profiles = profilesJson.profiles as unknown as Record<string, Profile>;
const matrix = compatibilityJson.matrix as unknown as Record<string, Record<string, { level: CompatLevel }>>;
const famous = famousJson.byType as unknown as Record<string, { name_ko: string; field: string; featured: boolean }[]>;

export interface ReportData {
  typeCode: string;
  flower: Flower;
  mirror: Profile["mirror"];
  /** 인구 비율 추정치(%) */
  populationPercent: number;
  strengths: Profile["strengths"];
  weaknesses: Profile["weaknesses"];
  careers: Profile["careers"];
  romantic: { style: string; advice: string };
  /** 궁합 미리보기 4개. 라벨은 점수표의 level 을 화면용으로 순화한 것(report_spec §3.8) */
  compatPreview: { typeCode: string; flower: Flower; levelLabel: string; line: string }[];
  socialTips: Profile["socialTips"];
  /** featured 로 고른 인물. 설명글은 합니다체에 유형 코드가 들어 있어 화면에 쓰지 않는다 */
  famousPeople: { name: string; field: string }[];
  growthMessage: string;
  growthAdvice: Profile["growthAdvice"];
  /** '더 알아보기'에만 쓴다(전문 용어 허용) */
  introduction: string;
  cognitiveStack: string[];
}

/** 유형 코드의 리포트 내용. 16유형 코드가 아니면 throw */
export function getReport(typeCode: string): ReportData {
  if (!isTypeCode(typeCode)) throw new Error(`알 수 없는 유형 코드: ${typeCode}`);
  const profile = profiles[typeCode];
  return {
    typeCode,
    flower: getFlower(typeCode),
    mirror: profile.mirror,
    populationPercent: profile.statistics.populationPercentage,
    strengths: profile.strengths,
    weaknesses: profile.weaknesses,
    careers: profile.careers,
    romantic: { style: profile.relationships.romantic.style, advice: profile.relationships.romantic.advice },
    compatPreview: profile.compatPreview.map(({ type, line }) => ({
      typeCode: type,
      flower: getFlower(type),
      levelLabel: reportSections.compatLevelLabels[matrix[typeCode][type].level],
      line,
    })),
    socialTips: profile.socialTips,
    famousPeople: famous[typeCode].filter((person) => person.featured).map(({ name_ko, field }) => ({ name: name_ko, field })),
    growthMessage: profile.growthMessage,
    growthAdvice: profile.growthAdvice,
    introduction: profile.introduction,
    cognitiveStack: profile.cognitiveStack,
  };
}

/** 정적 생성할 유형 코드 */
export const REPORT_TYPE_CODES = TYPE_CODES;
