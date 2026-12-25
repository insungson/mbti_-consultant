// 검사 진행 바: 쪽 수만큼 나뉜 칸(화분 10개). 칸 안은 그 쪽에서 답한 비율로 채운다 (design_spec §5.2).
export function ProgressBar({
  segments,
  value,
  max,
  label,
}: {
  /** 칸마다 채운 비율 0~1 */
  segments: number[];
  /** 답한 문항 수 */
  value: number;
  /** 전체 문항 수 */
  max: number;
  /** 스크린리더용 이름 (flow-copy test.progressLabel) */
  label: string;
}) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} className="flex gap-1">
      {segments.map((ratio, i) => (
        <span key={i} className="h-1.5 flex-1 overflow-hidden rounded-pill bg-line">
          <span
            className="block h-full rounded-pill bg-primary transition-[width]"
            style={{ width: `${Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%` }}
          />
        </span>
      ))}
    </div>
  );
}
