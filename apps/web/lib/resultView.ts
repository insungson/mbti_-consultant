// 저장된 결과를 화면이 쓰는 모양으로 바꾼다. 순수 함수(테스트 대상).
import { toDisplayRatio, type AssessmentResult, type AxisKey, type AxisResult, type Pole } from "@repo/core/assessment";
import { isTypeCode, reportSections } from "./content";
import { readResult } from "./storage";

/** 내 결과 리포트. 주소에는 유형 코드만 있고 개인 수치(축 %)는 없다 */
export function resultPath(typeCode: string): string {
  return `/result/${typeCode}`;
}

/** 공개 유형 페이지(공유 링크의 목적지) */
export function typePath(typeCode: string): string {
  return `/types/${typeCode}`;
}

/** 저장된 결과. 없거나 읽을 수 없으면 null */
export function storedResult(resultRaw: string | null): AssessmentResult | null {
  const read = readResult(resultRaw);
  return read.status === "ok" && isTypeCode(read.result.typeCode) ? read.result : null;
}

/** /result 로 왔을 때 보낼 곳: 결과가 있으면 그 유형의 리포트, 없으면 랜딩 (user_flow_spec §3) */
export function resultDestination(resultRaw: string | null): string {
  const result = storedResult(resultRaw);
  return result ? resultPath(result.typeCode) : "/";
}

const AXIS_ORDER: readonly AxisKey[] = ["EI", "SN", "TF", "JP"];
const AXIS_POLES: Record<AxisKey, readonly [Pole, Pole]> = {
  EI: ["E", "I"],
  SN: ["S", "N"],
  TF: ["T", "F"],
  JP: ["J", "P"],
};

export interface AxisSide {
  pole: Pole;
  /** "내향형" */
  label: string;
  /** 표시 비율(%). 두 쪽을 더하면 100 */
  percent: number;
}

export interface AxisRow {
  axis: AxisKey;
  /** 결과로 정해진 쪽 */
  dominant: AxisSide;
  opposite: AxisSide;
  /** 정해진 쪽의 설명 한 줄 */
  line: string;
  /** 경계 · 동점 안내 (report-sections.json axes.borderlineRule) */
  notes: string[];
}

/** 성향 스펙트럼 네 줄 (report_spec §3.2: 우세 쪽 = 50 + 강도 ÷ 2) */
export function axisRows(axes: Record<AxisKey, AxisResult>): AxisRow[] {
  const copy = reportSections.axes;
  return AXIS_ORDER.map((axis) => {
    const result = axes[axis];
    const other = AXIS_POLES[axis].find((pole) => pole !== result.pole) as Pole;
    const ratio = toDisplayRatio(result.percentage);
    const notes: string[] = [];
    if (result.borderline) notes.push(copy.borderlineNote);
    if (result.tieBroken) notes.push(copy.tieBrokenNote);
    return {
      axis,
      dominant: { pole: result.pole, label: copy.poles[result.pole].label, percent: ratio.dominant },
      opposite: { pole: other, label: copy.poles[other].label, percent: ratio.opposite },
      line: copy.poles[result.pole].line,
      notes,
    };
  });
}
