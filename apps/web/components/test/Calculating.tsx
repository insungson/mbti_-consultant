import Image from "next/image";
import { characterSrc, flowCopy, sceneSrc } from "@/lib/content";

/**
 * 결과 정리 중 (design_spec §5.3). 계산은 이미 끝나 있고, 이 화면은 짧은 연출이다(2초 이하).
 * 꽃봉오리가 열리는 움직임은 SVG 안에 있고, 움직임 줄이기 설정이면 멈춰 있다.
 */
export function Calculating() {
  const { calculating } = flowCopy;
  return (
    <main role="status" className="flex flex-1 flex-col items-center justify-center gap-4.5 px-gutter pb-10 text-center">
      <div className="flex items-end">
        <Image src={sceneSrc("bud")} alt="" width={120} height={120} unoptimized />
        <Image src={characterSrc("um")} alt="" width={84} height={84} unoptimized />
      </div>
      <h1 className="type-screen-title">{calculating.text}</h1>
      <p className="type-hand text-primary">{calculating.mascotLine}</p>
      <div aria-hidden="true" className="flex gap-2">
        <span className="size-2 animate-pulse rounded-pill bg-primary" />
        <span className="size-2 animate-pulse rounded-pill bg-sage [animation-delay:200ms]" />
        <span className="size-2 animate-pulse rounded-pill bg-line [animation-delay:400ms]" />
      </div>
    </main>
  );
}
