import Image from "next/image";
import { Card } from "@/components/Card";
import { MascotBubble } from "@/components/MascotBubble";
import { flowCopy, sceneSrc } from "@/lib/content";

/** 랜딩 히어로: 정원 그림 + 움의 한마디 → 헤드라인 · 서브라인 (design_spec §5.1) */
export function HeroCard() {
  const { landing } = flowCopy;
  return (
    <Card radius="hero" className="flex flex-col overflow-hidden">
      <div className="relative flex h-[132px] items-end justify-center">
        <Image src={sceneSrc("garden")} alt="" fill unoptimized className="object-cover object-bottom" />
        <MascotBubble line={landing.mascotLine} size={92} className="relative mb-1.5 px-2" />
      </div>
      <div className="flex flex-col gap-2 px-5 pt-4.5 pb-5">
        <h1 className="type-hero text-balance">{landing.headline}</h1>
        <p>{landing.subline}</p>
      </div>
    </Card>
  );
}
