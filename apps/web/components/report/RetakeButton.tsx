"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/Button";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { flowCopy } from "@/lib/content";

/** [다시 검사하기]: 지금 결과가 바뀐다는 것을 한 번 확인받고 검사로 간다 (user_flow_spec §7.1) */
export function RetakeButton({ placement }: { placement: "header" | "bottom" }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const { result } = flowCopy;

  return (
    <>
      {placement === "header" ? (
        <button
          type="button"
          className="inline-flex min-h-touch-min items-center text-chat text-primary hover:text-primary-hover"
          onClick={() => setConfirming(true)}
        >
          {result.retakeButton}
        </button>
      ) : (
        <Button variant="secondary" onClick={() => setConfirming(true)}>
          {result.retakeButton}
        </Button>
      )}
      <ConfirmDialog
        open={confirming}
        message={result.retakeConfirm}
        confirmLabel={result.retakeConfirmButton}
        cancelLabel={result.cancelButton}
        onConfirm={() => {
          setConfirming(false);
          router.push("/test");
        }}
        onCancel={() => setConfirming(false)}
      />
    </>
  );
}
