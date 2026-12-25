import Image from "next/image";
import { Button } from "@/components/Button";
import { Footer } from "@/components/Footer";
import { ProgressBar } from "@/components/ProgressBar";
import { characterSrc, fill, flowCopy } from "@/lib/content";
import { TestHeader } from "./TestHeader";

/** 하던 검사가 있는 채로 다시 왔을 때: [이어서 하기] [처음부터] (user_flow_spec §5.3) */
export function ResumeGate({
  answered,
  total,
  segments,
  onResume,
  onRestart,
}: {
  answered: number;
  total: number;
  segments: number[];
  onResume: () => void;
  onRestart: () => void;
}) {
  const { landing, test } = flowCopy;
  return (
    <>
      <div className="px-gutter pt-3">
        <TestHeader />
      </div>
      <main className="flex flex-1 flex-col items-center justify-center gap-5 px-gutter pb-10 text-center">
        <Image src={characterSrc("um")} alt="" width={84} height={84} unoptimized />
        <h1 className="type-report-section text-balance">{fill(landing.resumeBanner, { answered })}</h1>
        <div className="w-full">
          <ProgressBar segments={segments} value={answered} max={total} label={test.progressLabel} />
        </div>
        <div className="flex w-full flex-col gap-2">
          <Button onClick={onResume}>{landing.resumeButton}</Button>
          <Button variant="secondary" onClick={onRestart}>
            {landing.restartButton}
          </Button>
        </div>
      </main>
      <Footer />
    </>
  );
}
