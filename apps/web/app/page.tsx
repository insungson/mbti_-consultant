import questionsJson from "@data/questions.json";
import { buildPages, type QuestionsFile } from "@repo/core/assessment";
import type { Metadata } from "next";
import { AppHeader } from "@/components/AppHeader";
import { Footer } from "@/components/Footer";
import { CounselorCards } from "@/components/landing/CounselorCards";
import { HeroCard } from "@/components/landing/HeroCard";
import { LandingActions } from "@/components/landing/LandingActions";
import { TypesCard } from "@/components/landing/TypesCard";
import { sharePreview } from "@/lib/site";

// 랜딩 (design_spec §5.1 · user_flow_spec §4 · 시안 round2/03 왼쪽, round3/01)
// 문항 본문은 브라우저로 보내지 않는다. 진행 기록을 읽는 데 필요한 문항 버전과 쪽별 id만 넘긴다.
export const metadata: Metadata = sharePreview({ path: "/" });

const questions = questionsJson as QuestionsFile;
const pageIds = buildPages(questions).map((page) => page.map((question) => question.id));

export default function LandingPage() {
  return (
    <>
      <AppHeader />
      <main className="flex flex-1 flex-col gap-3.5 px-gutter pt-4">
        <HeroCard />
        <LandingActions questionsVersion={questions._meta.version} pageIds={pageIds} />
        <TypesCard />
        <CounselorCards />
      </main>
      <Footer />
    </>
  );
}
