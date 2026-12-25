import type { Question } from "@repo/core/assessment";
import { flowCopy } from "@/lib/content";

// 7점 원의 지름: 양끝이 크고 가운데가 작다. 색은 한 가지(잎) (design_spec §5.2)
const CIRCLE = [34, 29, 24, 18, 24, 29, 34];

/** uid: 화면 인스턴스마다 다른 값(useId). 보존된 다른 화면과 id가 겹치지 않게 한다 */
export function questionElementId(uid: string, questionId: string): string {
  return `${uid}-${questionId}`;
}

/**
 * 문항 하나. 브라우저의 라디오 버튼을 쓴다 — 방향키로 옮겨 고를 수 있고, 스크린리더는 7단계 라벨을 읽는다.
 * - 지금 문항(아직 답하지 않은 첫 문항): 흰 카드 + 연한 테두리
 * - 답한 문항: 한 걸음 물러나 보이게 한다. 시안은 카드 전체를 0.55로 흐리게 했지만 그러면 글자 대비가 4.5:1에 못 미쳐서,
 *   글자는 보조 색(6.4:1)으로 바꾸고 원만 흐리게 한다
 */
export function QuestionCard({
  uid,
  question,
  value,
  current,
  scale,
  onAnswer,
}: {
  uid: string;
  question: Question;
  value: number | undefined;
  current: boolean;
  /** data/questions.json instructions.scale (1~7과 스크린리더용 라벨) */
  scale: { value: number; label: string }[];
  onAnswer: (questionId: string, value: number) => void;
}) {
  const elementId = questionElementId(uid, question.id);
  const textId = `${elementId}-text`;
  const { scaleEnds } = flowCopy.test;
  const answered = value !== undefined;
  return (
    <div
      id={elementId}
      role="radiogroup"
      aria-labelledby={textId}
      className={`group flex scroll-mt-28 flex-col gap-1.5 rounded-card px-2.5 pt-3 pb-2.5 ${
        current ? "bg-surface ring-2 ring-line" : ""
      }`}
    >
      <p id={textId} className={`leading-[1.55] ${answered ? "text-text-sub" : ""}`}>
        {question.text_ko}
      </p>
      {/* 좁은 화면(375 미만)에서는 줄을 카드 안쪽 여백까지 넓혀 한 칸이 44px 아래로 내려가지 않게 한다(360 폭에서 45px) */}
      <div
        className={`flex items-center justify-between transition-opacity max-[374px]:-mx-2.5 ${
          answered ? "opacity-60 group-focus-within:opacity-100 group-hover:opacity-100" : ""
        }`}
      >
        {scale.map((step, i) => (
          <label key={step.value} className="flex h-touch-min min-w-0 flex-1 cursor-pointer items-center justify-center">
            <input
              type="radio"
              name={elementId}
              value={step.value}
              checked={value === step.value}
              onChange={() => onAnswer(question.id, step.value)}
              aria-label={step.label}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className={`rounded-pill border-2 bg-surface peer-checked:border-primary peer-checked:bg-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary-hover ${
                current ? "border-primary" : "border-sage"
              }`}
              style={{ width: CIRCLE[i], height: CIRCLE[i] }}
            />
          </label>
        ))}
      </div>
      <div className="flex justify-between text-caption text-text-sub">
        <span>{scaleEnds.left}</span>
        <span>{scaleEnds.right}</span>
      </div>
    </div>
  );
}
