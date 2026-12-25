"use client";

import type { AssessmentResult } from "@repo/core/assessment";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ButtonLink } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { flowCopy } from "@/lib/content";
import { resultPath } from "@/lib/resultView";
import { saveSelfSelected } from "@/lib/storage";
import { track } from "@/lib/track";
import { useStoredResult } from "@/lib/useStoredResult";

/**
 * 공개 유형 페이지의 위쪽 배너 (user_flow_spec §7.2 · §7.4, 시안 round3/03).
 * - "이 유형이 궁금했나요?" [나도 검사해 보기] → 랜딩
 * - [이 유형으로 보기] → 이 유형을 내 결과로 저장(직접 선택)하고 내 리포트로. 검사 결과가 있으면 먼저 묻는다
 * - 이미 내 결과가 이 유형이면 [내 결과 다시 보기]만 보인다
 */
export function PublicBanner({ selfResult }: { selfResult: Omit<AssessmentResult, "completedAt"> }) {
  const router = useRouter();
  const { ready, result } = useStoredResult();
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);
  const { typeCode } = selfResult;
  const { share, selfSelect, landing, result: resultCopy } = flowCopy;

  if (ready && result?.typeCode === typeCode) {
    return (
      <ButtonLink href={resultPath(typeCode)} variant="secondary">
        {landing.myResultButton}
      </ButtonLink>
    );
  }

  function pick() {
    setConfirming(false);
    if (!saveSelfSelected({ ...selfResult, completedAt: new Date().toISOString() })) {
      setFailed(true);
      return;
    }
    track("type_self_selected", { typeCode });
    router.push(resultPath(typeCode));
  }

  return (
    <Card radius="small" className="flex flex-col gap-3 p-4">
      <p className="font-display text-[17px] leading-[1.4] font-bold">{share.receivedBanner}</p>
      <div className="flex gap-2">
        <ButtonLink href="/" size="inline" className="flex-1 px-2!">
          {share.receivedButton}
        </ButtonLink>
        <Button
          variant="secondary"
          size="inline"
          className="flex-1 px-2!"
          // 검사로 얻은 결과가 있을 때만 묻는다. 직접 고른 유형을 다른 유형으로 바꾸는 것은 묻지 않는다
          onClick={() => (result?.source === "test" ? setConfirming(true) : pick())}
        >
          {selfSelect.replaceConfirmButton}
        </Button>
      </div>
      {failed ? (
        <p role="status" className="text-small text-text-sub">
          {resultCopy.saveFailed}
        </p>
      ) : null}
      <ConfirmDialog
        open={confirming}
        message={selfSelect.replaceConfirm}
        confirmLabel={selfSelect.replaceConfirmButton}
        cancelLabel={selfSelect.cancelButton}
        onConfirm={pick}
        onCancel={() => setConfirming(false)}
      />
    </Card>
  );
}
