import { AppHeader } from "@/components/AppHeader";
import { ButtonLink } from "@/components/Button";
import { Footer } from "@/components/Footer";
import { MascotBubble } from "@/components/MascotBubble";
import { flowCopy } from "@/lib/content";

// 임시 홈. 랜딩 화면은 1-3에서 시안을 함께 조정한 뒤 만든다(docs/plan/stage1_plan.md).
export default function Home() {
  return (
    <>
      <AppHeader />
      <main className="flex flex-1 flex-col gap-4 px-gutter pt-6">
        <MascotBubble line={flowCopy.landing.mascotLine} />
        <h1 className="type-hero text-balance">{flowCopy.landing.headline}</h1>
        <p>{flowCopy.landing.subline}</p>
        <ButtonLink href="/styleguide" variant="secondary">
          styleguide
        </ButtonLink>
      </main>
      <Footer />
    </>
  );
}
