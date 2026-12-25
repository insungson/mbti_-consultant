// 리포트: 16유형의 내용이 빠짐없이 모이는지, 섹션 · 칩 · 상담 연결이 데이터와 맞는지, 성향 스펙트럼 계산.
import { describe, expect, test } from "bun:test";
import type { AxisKey, AxisResult } from "@repo/core/assessment";
import { COUNSELORS, TYPE_CODES, reportSections } from "../lib/content";
import { getReport } from "../lib/report";
import { CHIP_NAV, REPORT_SECTION_IDS, ctaButtonLabel, sectionMeta, subTitle } from "../lib/reportSections";
import { axisRows, resultDestination, resultPath, storedResult, typePath } from "../lib/resultView";
import { serializeResult } from "../lib/storage";

describe("리포트 내용 (lib/report.ts)", () => {
  test("16유형 모두 섹션에 필요한 내용이 있다", () => {
    for (const code of TYPE_CODES) {
      const report = getReport(code);
      expect(report.typeCode).toBe(code);
      expect(report.mirror.headline.length, code).toBeGreaterThan(0);
      expect(report.mirror.lines.length, code).toBeGreaterThanOrEqual(3);
      expect(report.populationPercent, code).toBeGreaterThan(0);
      expect(report.strengths.length, code).toBeGreaterThanOrEqual(4);
      expect(report.weaknesses.length, code).toBeGreaterThanOrEqual(4);
      for (const weakness of report.weaknesses) expect(weakness.recovery.length, code).toBeGreaterThan(0);
      expect(report.careers.workStyle.length, code).toBeGreaterThanOrEqual(2);
      expect(report.careers.recommended.length, code).toBeGreaterThanOrEqual(3);
      expect(report.careers.lessIdeal.length, code).toBeGreaterThanOrEqual(2);
      expect(report.romantic.style.length, code).toBeGreaterThan(0);
      expect(report.romantic.advice.length, code).toBeGreaterThan(0);
      expect(report.socialTips.length, code).toBe(3);
      expect(report.growthMessage.length, code).toBeGreaterThan(0);
      expect(report.growthAdvice.length, code).toBeGreaterThanOrEqual(3);
      expect(report.introduction.length, code).toBeGreaterThan(0);
      expect(report.cognitiveStack.length, code).toBe(4);
    }
  });

  test("궁합 미리보기는 자기 자신이 아닌 4개이고, 라벨은 순화한 세 가지 중 하나다", () => {
    const labels = new Set(Object.values(reportSections.compatLevelLabels));
    for (const code of TYPE_CODES) {
      const { compatPreview } = getReport(code);
      expect(compatPreview.length, code).toBe(4);
      expect(new Set(compatPreview.map((item) => item.typeCode)).size, code).toBe(4);
      for (const item of compatPreview) {
        expect(item.typeCode, code).not.toBe(code);
        expect(TYPE_CODES, code).toContain(item.typeCode);
        expect(labels.has(item.levelLabel), `${code} → ${item.typeCode}`).toBe(true);
        expect(item.line.length, code).toBeGreaterThan(0);
      }
    }
  });

  test("닮은 사람은 유형마다 3~4명이고 이름이 겹치지 않는다", () => {
    for (const code of TYPE_CODES) {
      const { famousPeople } = getReport(code);
      expect(famousPeople.length, code).toBeGreaterThanOrEqual(3);
      expect(famousPeople.length, code).toBeLessThanOrEqual(4);
      expect(new Set(famousPeople.map((person) => person.name)).size, code).toBe(famousPeople.length);
    }
  });

  test("16유형 코드가 아니면 오류", () => {
    expect(() => getReport("XXXX")).toThrow(/알 수 없는 유형 코드/);
    expect(() => getReport("constructor")).toThrow(/알 수 없는 유형 코드/);
  });
});

describe("섹션 정보 (data/report-sections.json)", () => {
  test("화면이 그리는 섹션과 순서까지 같다", () => {
    expect(reportSections.sections.map((section) => section.id)).toEqual([...REPORT_SECTION_IDS]);
  });

  test("칩은 모든 섹션을 순서대로 한 번씩 나눠 가진다", () => {
    expect(CHIP_NAV.chips.flatMap((chip) => chip.sections)).toEqual([...REPORT_SECTION_IDS]);
    expect(CHIP_NAV.chips.map((chip) => chip.label)).toEqual(["나", "일", "사랑", "궁합", "관계", "성장"]);
    expect(new Set(CHIP_NAV.chips.map((chip) => chip.id)).size).toBe(CHIP_NAV.chips.length);
  });

  test("상담 연결은 있는 상담사를 가리킨다", () => {
    const ids = COUNSELORS.map((counselor): string => counselor.id);
    for (const id of REPORT_SECTION_IDS) {
      const { cta } = sectionMeta(id);
      if (cta) expect(ids, id).toContain(cta.personaId);
    }
    expect(reportSections.finalCta.cards.map((card) => card.personaId)).toEqual(ids);
    expect(ctaButtonLabel("career")).toBe("지온에게 물어보기");
  });

  test("화면이 쓰는 소제목과 안내 문구가 있다", () => {
    for (const key of ["workStyle", "recommended", "lessIdeal"]) expect(subTitle("careers", key).length).toBeGreaterThan(0);
    expect(subTitle("growth", "growthAdvice").length).toBeGreaterThan(0);
    expect(subTitle("moreInfo", "cognitiveStack").length).toBeGreaterThan(0);
    expect(() => subTitle("careers", "none")).toThrow(/없는 소제목/);
    expect(reportSections.notices.population).toContain("{percent}");
  });
});

describe("성향 스펙트럼 (lib/resultView.ts)", () => {
  const axis = (pole: AxisResult["pole"], percentage: number, extra: Partial<AxisResult> = {}): AxisResult => ({
    pole,
    score: 0,
    percentage,
    borderline: false,
    tieBroken: false,
    ...extra,
  });
  const axes: Record<AxisKey, AxisResult> = {
    EI: axis("I", 44),
    SN: axis("N", 36),
    TF: axis("F", 7, { borderline: true }),
    JP: axis("P", 0, { borderline: true, tieBroken: true }),
  };
  const rows = axisRows(axes);

  test("정해진 쪽이 앞에 오고, 두 쪽을 더하면 100이다", () => {
    expect(rows.map((row) => row.axis)).toEqual(["EI", "SN", "TF", "JP"]);
    expect(rows[0].dominant).toEqual({ pole: "I", label: "내향형", percent: 72 });
    expect(rows[0].opposite).toEqual({ pole: "E", label: "외향형", percent: 28 });
    expect(rows[0].line).toBe(reportSections.axes.poles.I.line);
    for (const row of rows) expect(row.dominant.percent + row.opposite.percent).toBe(100);
  });

  test("경계 · 동점이면 안내가 붙는다", () => {
    expect(rows[0].notes).toEqual([]);
    expect(rows[2].notes).toEqual([reportSections.axes.borderlineNote]);
    expect(rows[3].dominant.percent).toBe(50);
    expect(rows[3].notes).toEqual([reportSections.axes.borderlineNote, reportSections.axes.tieBrokenNote]);
  });
});

describe("결과에 따라 갈 곳", () => {
  const self = serializeResult({ typeCode: "INFP", source: "self", scoringVersion: "1.1.0", completedAt: "2026-12-25T00:00:00.000Z" });

  test("저장된 결과가 있으면 그 유형의 리포트, 없거나 읽을 수 없으면 랜딩", () => {
    expect(resultDestination(self)).toBe("/result/INFP");
    expect(resultDestination(null)).toBe("/");
    expect(resultDestination("{")).toBe("/");
    expect(resultDestination(JSON.stringify({ v: 1, typeCode: "XXXX", source: "self", scoringVersion: "1", completedAt: "" }))).toBe("/");
  });

  test("주소에는 유형 코드만 들어간다", () => {
    expect(resultPath("INFP")).toBe("/result/INFP");
    expect(typePath("INFP")).toBe("/types/INFP");
    expect(storedResult(self)?.source).toBe("self");
    expect(storedResult(null)).toBeNull();
  });
});
