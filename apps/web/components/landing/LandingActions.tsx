"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button, ButtonLink } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FlowerCircle, SeasonBadge, TypeChip } from "@/components/Flower";
import { ProgressBar } from "@/components/ProgressBar";
import { fill, flowCopy, getFlower } from "@/lib/content";
import { landingState, type LandingState } from "@/lib/landing";
import { resultPath } from "@/lib/resultView";
import { STORAGE_KEYS, clearProgress, markTestSession } from "@/lib/storage";
import { useStoredRaw } from "@/lib/useStoredRaw";

/**
 * 랜딩의 상태 카드와 버튼 묶음 (user_flow_spec §4, 시안 round3/01-landing-states).
 * - 처음: [검사 시작하기] [이미 내 유형을 알아요]
 * - 검사 진행 중: 진행 카드([이어서 하기] [처음부터])가 [검사 시작하기]를 대신한다
 * - 결과 있음: 내 꽃 카드([내 결과 다시 보기]) + [다시 검사하기](확인 창)
 * 서버가 그린 첫 화면은 '처음'이고, 브라우저에서 기기 저장 값을 읽은 뒤 바뀐다.
 */
export function LandingActions({ questionsVersion, pageIds }: { questionsVersion: string; pageIds: string[][] }) {
  const progressRaw = useStoredRaw(STORAGE_KEYS.progress);
  const resultRaw = useStoredRaw(STORAGE_KEYS.result);
  const { progress, result } = useMemo(
    () => landingState(progressRaw, resultRaw, questionsVersion, pageIds),
    [progressRaw, resultRaw, questionsVersion, pageIds]
  );
  const router = useRouter();
  const [confirmingRetake, setConfirmingRetake] = useState(false);
  const { landing, result: resultCopy } = flowCopy;

  return (
    <>
      {result ? <ResultCard typeCode={result.typeCode} /> : null}
      {progress ? (
        <ProgressCard
          progress={progress}
          onRestart={() => {
            clearProgress();
            router.push("/test");
          }}
        />
      ) : null}

      <div className="flex flex-col gap-2">
        {progress ? null : result ? (
          <Button variant="secondary" onClick={() => setConfirmingRetake(true)}>
            {resultCopy.retakeButton}
          </Button>
        ) : (
          <ButtonLink href="/test" hint={landing.startHint}>
            {landing.startButton}
          </ButtonLink>
        )}
        <ButtonLink href="/types" variant="secondary">
          {landing.knowTypeButton}
        </ButtonLink>
      </div>

      <ConfirmDialog
        open={confirmingRetake}
        message={resultCopy.retakeConfirm}
        confirmLabel={resultCopy.retakeConfirmButton}
        cancelLabel={resultCopy.cancelButton}
        onConfirm={() => {
          setConfirmingRetake(false);
          router.push("/test");
        }}
        onCancel={() => setConfirmingRetake(false)}
      />
    </>
  );
}

function ProgressCard({
  progress,
  onRestart,
}: {
  progress: NonNullable<LandingState["progress"]>;
  onRestart: () => void;
}) {
  const { landing, test } = flowCopy;
  return (
    <Card className="flex flex-col gap-3 p-4">
      <p className="leading-[1.5]">{fill(landing.resumeBanner, { answered: progress.answered })}</p>
      <ProgressBar
        segments={progress.segments}
        value={progress.answered}
        max={progress.total}
        label={test.progressLabel}
      />
      <div className="flex gap-2">
        {/* 여기서 이미 골랐으므로 검사 화면이 다시 묻지 않게 표시해 둔다 */}
        <ButtonLink href="/test" size="inline" className="flex-1" onClick={markTestSession}>
          {landing.resumeButton}
        </ButtonLink>
        <Button variant="tint" size="inline" className="flex-none basis-[104px]" onClick={onRestart}>
          {landing.restartButton}
        </Button>
      </div>
    </Card>
  );
}

function ResultCard({ typeCode }: { typeCode: string }) {
  const flower = getFlower(typeCode);
  return (
    <Card className="flex flex-col gap-3.5 p-4">
      <div className="flex items-center gap-3.5">
        <FlowerCircle typeCode={typeCode} size={64} decorative />
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <SeasonBadge season={flower.season} />
            <TypeChip typeCode={typeCode} />
          </div>
          <p className="type-report-section leading-[1.3]">{flower.name}</p>
        </div>
      </div>
      <ButtonLink href={resultPath(typeCode)} size="inline">
        {flowCopy.landing.myResultButton}
      </ButtonLink>
    </Card>
  );
}
