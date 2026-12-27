import type { Metadata } from "next";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { FlowerCircle, TypeChip } from "@/components/Flower";
import { Footer } from "@/components/Footer";
import { TYPE_CODES, flowCopy, getFlower, getSeason, type Season } from "@/lib/content";
import { typePath } from "@/lib/resultView";
import { sharePreview } from "@/lib/site";

// 16가지 꽃 목록: 둘러보기 + 내 유형 고르기 (user_flow_spec §3 · §7.2, 시안 round3/03)
// 꽃을 누르면 그 유형의 공개 페이지로 가고, 거기서 [이 유형으로 보기]로 내 유형을 정한다.
const title = flowCopy.landing.typesCard.title;
const description = flowCopy.selfSelect.body;
export const metadata: Metadata = { title, description, ...sharePreview({ title, description, path: "/types" }) };

// 계절 · 꽃은 크기와 모습이 모두 같다. 순서는 꽃 파일의 순서(봄 → 여름 → 가을 → 겨울)를 따른다
const SEASONS: Season[] = ["spring", "summer", "autumn", "winter"];
const DOT: Record<Season, string> = {
  spring: "bg-spring-dot",
  summer: "bg-summer-dot",
  autumn: "bg-autumn-dot",
  winter: "bg-winter-dot",
};

export default function TypesPage() {
  return (
    <>
      <AppHeader />
      <main className="flex flex-1 flex-col gap-6 px-gutter pt-4 pb-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="type-screen-title">{flowCopy.landing.typesCard.title}</h1>
          <p className="text-text-sub">{flowCopy.selfSelect.body}</p>
        </div>
        {SEASONS.map((season) => {
          const { name, tagline } = getSeason(season);
          return (
            <section key={season} aria-label={name} className="flex flex-col gap-2.5">
              <h2 className="flex flex-wrap items-center gap-x-2">
                <span className={`size-2.5 rounded-pill ${DOT[season]}`} aria-hidden="true" />
                <span className="font-display text-[18px] font-bold">{name}</span>
                <span className="text-small text-text-sub">{tagline}</span>
              </h2>
              <ul className="grid grid-cols-2 gap-2">
                {TYPE_CODES.filter((code) => getFlower(code).season === season).map((code) => {
                  const flower = getFlower(code);
                  return (
                    <li key={code}>
                      <Link
                        href={typePath(code)}
                        className="flex h-full flex-col items-center gap-1.5 rounded-card-small bg-surface px-3 pt-4 pb-3.5 text-center text-text no-underline hover:text-text"
                      >
                        <FlowerCircle typeCode={code} size={72} decorative />
                        <TypeChip typeCode={code} />
                        <span className="font-display text-[18px] leading-[1.3] font-bold">{flower.name}</span>
                        <span className="text-caption text-text-sub">{flower.line}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </main>
      <Footer />
    </>
  );
}
