import questionsJson from "@data/questions.json";
import scoringJson from "@data/scoring.json";
import type { AxisKey, QuestionsFile, ScoringFile } from "@repo/core/assessment";
import type { Metadata } from "next";
import { TestFlow } from "@/components/test/TestFlow";
import { flowCopy } from "@/lib/content";
import { NO_INDEX } from "@/lib/site";

// 검사 (design_spec §5.2 · §5.3, user_flow_spec §5 · §6, 시안 round2/03 · round3/02)
// 채점은 브라우저에서 한다(API 없음). 화면과 채점에 필요한 필드만 넘긴다.
// 검색에는 올리지 않는다(stage3_plan.md P12)
export const metadata: Metadata = { title: flowCopy.landing.startButton, robots: NO_INDEX };

const source = questionsJson as QuestionsFile;
const questionsFile: QuestionsFile = {
  _meta: { version: source._meta.version },
  instructions: source.instructions,
  presentation: {
    perPage: source.presentation.perPage,
    rule: source.presentation.rule,
    order: source.presentation.order,
  },
  questions: source.questions.map(({ id, axis, direction, text_ko, reverseScored }) => ({
    id,
    axis,
    direction,
    text_ko,
    reverseScored,
  })),
  tieBreakers: source.tieBreakers,
};

const scoringSource = scoringJson as unknown as ScoringFile;
const AXES: AxisKey[] = ["EI", "SN", "TF", "JP"];
const scoringFile: ScoringFile = {
  _meta: { version: scoringSource._meta.version },
  centerValue: scoringSource.centerValue,
  axes: Object.fromEntries(
    AXES.map((axis) => {
      const { poles, questionIds, maxScore } = scoringSource.axes[axis];
      return [axis, { poles, questionIds, maxScore }];
    })
  ) as ScoringFile["axes"],
  borderline: scoringSource.borderline,
};

export default function TestPage() {
  return <TestFlow questionsFile={questionsFile} scoringFile={scoringFile} />;
}
