import type { Metadata } from "next";
import { AppHeader } from "@/components/AppHeader";
import { Button, ButtonLink } from "@/components/Button";
import { Card } from "@/components/Card";
import { FlowerCircle, SeasonBadge, TypeChip } from "@/components/Flower";
import { Footer } from "@/components/Footer";
import { MascotBubble } from "@/components/MascotBubble";
import { ProgressBar } from "@/components/ProgressBar";
import { TabBar } from "@/components/TabBar";
import { TYPE_CODES, flowCopy, getFlower, getSeason, type Season } from "@/lib/content";

// 개발용 화면: 토큰 · 글꼴 · 공통 부품을 한눈에 확인한다. 사용자에게 가는 길은 없고, 1-6에서 뺀다.
// 이 화면의 작은 제목은 개발용 라벨이라 data/ 에 두지 않았다.
export const metadata: Metadata = { title: "styleguide", robots: { index: false } };

const SEASONS: Season[] = ["spring", "summer", "autumn", "winter"];
const COLORS = [
  "bg-bg", "bg-surface", "bg-primary", "bg-primary-hover", "bg-primary-tint", "bg-text", "bg-text-sub",
  "bg-text-muted", "bg-line", "bg-chip", "bg-accent", "bg-sage", "bg-disabled-bg",
];
const TYPE_STYLES = [
  "type-hero", "type-mirror", "type-flower-name", "type-screen-title", "type-report-section", "type-section",
  "type-body", "type-chat", "type-small", "type-caption", "type-hand",
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-chat tracking-[0.04em] text-text-sub">{title}</h2>
      {children}
    </section>
  );
}

export default function Styleguide() {
  const sample = getFlower("INFP");
  return (
    <>
      <AppHeader />
      <main className="flex flex-1 flex-col gap-8 px-gutter py-6">
        <Section title="mascot">
          <MascotBubble line={flowCopy.landing.mascotLine} />
        </Section>

        <Section title="button">
          <ButtonLink href="/" hint={flowCopy.landing.startHint}>
            {flowCopy.landing.startButton}
          </ButtonLink>
          <ButtonLink href="/" variant="secondary">
            {flowCopy.landing.knowTypeButton}
          </ButtonLink>
          <div className="flex gap-2">
            <Button variant="tint" size="inline" className="flex-none basis-[96px]">
              {flowCopy.test.prevButton}
            </Button>
            <Button size="inline" className="flex-1" disabled>
              {flowCopy.test.nextButton}
            </Button>
          </div>
          <ButtonLink href="/" variant="soft" className="self-start">
            {flowCopy.landing.myResultButton}
          </ButtonLink>
        </Section>

        <Section title="progress">
          <ProgressBar segments={[1, 1, 0.5, 0, 0, 0, 0, 0, 0, 0]} value={15} max={60} label={flowCopy.test.progressLabel} />
          <p className="type-section">{flowCopy.test.pageTitle[2]}</p>
        </Section>

        <Section title="flower card">
          <Card className="flex flex-col items-start gap-3 p-5">
            <SeasonBadge season={sample.season} />
            <div className="flex items-center gap-4">
              <FlowerCircle typeCode="INFP" decorative />
              <div className="flex flex-col gap-1.5">
                <TypeChip typeCode="INFP" />
                <p className="type-flower-name">{sample.name}</p>
              </div>
            </div>
            <p className="text-text-sub">{sample.line}</p>
          </Card>
        </Section>

        <Section title="16 flowers">
          {SEASONS.map((season) => (
            <Card key={season} radius="small" className="flex flex-col gap-3 p-4">
              <div className="flex items-center gap-2">
                <SeasonBadge season={season} />
                <span className="text-small text-text-sub">{getSeason(season).tagline}</span>
              </div>
              <ul className="grid grid-cols-4 gap-2">
                {TYPE_CODES.filter((code) => getFlower(code).season === season).map((code) => (
                  <li key={code} className="flex flex-col items-center gap-1 text-center">
                    <FlowerCircle typeCode={code} size={64} decorative />
                    <span className="text-small">{getFlower(code).name}</span>
                    <span className="text-caption text-text-muted">{code}</span>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </Section>

        <Section title="type">
          {TYPE_STYLES.map((style) => (
            <p key={style} className={style}>
              {style === "type-hand" ? flowCopy.calculating.mascotLine : flowCopy.landing.headline}
              <span className="ml-2 font-body text-caption font-normal text-text-muted">{style}</span>
            </p>
          ))}
        </Section>

        <Section title="color">
          <ul className="grid grid-cols-4 gap-2">
            {COLORS.map((color) => (
              <li key={color} className="flex flex-col gap-1 text-caption text-text-sub">
                <span className={`h-10 rounded-card-small inset-ring inset-ring-line ${color}`} />
                {color.replace("bg-", "")}
              </li>
            ))}
          </ul>
        </Section>
      </main>
      <Footer />
      <TabBar current="home" />
    </>
  );
}
