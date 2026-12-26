import type { AssessmentResult } from "@repo/core/assessment";
import Image from "next/image";
import { useId, type ReactNode } from "react";
import { AppHeader } from "@/components/AppHeader";
import { ButtonLink } from "@/components/Button";
import { Card } from "@/components/Card";
import { FlowerCircle, SeasonBadge, TypeChip } from "@/components/Flower";
import { TabBar } from "@/components/TabBar";
import { PARTNER_PERSONA } from "@/lib/chatStorage";
import { characterSrc, fill, flowCopy, reportSections } from "@/lib/content";
import type { ReportData } from "@/lib/report";
import { counselorOf, ctaButtonLabel, sectionMeta, subTitle, type ReportSectionId } from "@/lib/reportSections";
import { AxesSection } from "./AxesSection";
import { ChatCtaLink } from "./ChatCtaLink";
import { PublicBanner } from "./PublicBanner";
import { ResultGuard } from "./ResultGuard";
import { RetakeButton } from "./RetakeButton";
import { SectionNav } from "./SectionNav";
import { ShareButton } from "./ShareButton";

/**
 * 결과 리포트 (report_spec §2 · §3, design_spec §5.4 · §5.5, 시안 round2/04 · round3/03).
 * 내 결과(/result/[code])와 공개 유형 페이지(/types/[code])가 같이 쓴다. 다른 점은 둘뿐이다:
 * - mine: 헤더의 [다시 검사하기] + 성향 스펙트럼(기기 저장 값) + 하단 탭 '내 결과'
 * - public: 위쪽 배너("이 유형이 궁금했나요?") + 성향 스펙트럼 없음
 * 섹션 순서와 제목은 data/report-sections.json 을 따른다.
 */
export function Report({
  data,
  variant,
  selfResult,
}: {
  data: ReportData;
  variant: "mine" | "public";
  /** public 에서 [이 유형으로 보기]를 눌렀을 때 저장할 결과(시각 제외) */
  selfResult?: Omit<AssessmentResult, "completedAt">;
}) {
  const { typeCode } = data;
  const mine = variant === "mine";
  return (
    <div data-report className="contents">
      <AppHeader right={mine ? <RetakeButton placement="header" /> : undefined} />
      {mine ? <ResultGuard typeCode={typeCode} /> : null}
      <SectionNav typeCode={typeCode} />
      <main className="flex flex-1 flex-col gap-9 px-gutter pt-4 pb-8">
        <div className="flex flex-col gap-3.5">
          {!mine && selfResult ? <PublicBanner selfResult={selfResult} /> : null}
          <FlowerHero data={data} />
          <ShareButton typeCode={typeCode} />
        </div>
        {mine ? <AxesSection typeCode={typeCode} /> : null}
        <Population data={data} />
        <Strengths data={data} />
        <Weaknesses data={data} />
        <Careers data={data} />
        <Romantic data={data} />
        <CompatPreview data={data} />
        <SocialTips data={data} />
        <FamousPeople data={data} />
        <Growth data={data} />
        <FinalCta />
        <MoreInfo data={data} />
        <div className="flex flex-col gap-2">
          <ShareButton typeCode={typeCode} variant={mine ? "primary" : "secondary"} />
          {mine ? (
            <RetakeButton placement="bottom" />
          ) : (
            <ButtonLink href="/">{flowCopy.share.receivedButton}</ButtonLink>
          )}
        </div>
      </main>
      <TabBar current={mine ? "result" : undefined} />
    </div>
  );
}

// ── 공통 조각 ────────────────────────────────────────────────────────────────

function Section({ id, title, children }: { id: ReportSectionId; title?: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section data-section={id} aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="type-report-section">
        {title ?? sectionMeta(id).title}
      </h2>
      {children}
    </section>
  );
}

function SubTitle({ children }: { children: ReactNode }) {
  return <h3 className="pt-1 text-chat text-text-sub">{children}</h3>;
}

/** 흰 카드 안의 작은 제목(고운바탕 16). 섹션 제목(h2) 바로 아래면 h3, 소제목(h3) 아래면 nested 로 h4 */
function ItemTitle({ children, nested = false }: { children: ReactNode; nested?: boolean }) {
  const Heading = nested ? "h4" : "h3";
  return <Heading className="font-display text-[16px] leading-[1.45] font-bold">{children}</Heading>;
}

/** 한 걸음 권하는 말(회복 실마리 · 연애 조언): 새순 바탕 */
function Hint({ children }: { children: ReactNode }) {
  return <p className="rounded-card-small bg-primary-tint px-3.5 py-3 text-chat">{children}</p>;
}

function Notice({ children }: { children: ReactNode }) {
  return <p className="text-small text-text-sub">{children}</p>;
}

/** 섹션 끝의 상담 연결 카드 (design_spec §5.5): 새순 바탕 + 상담사 얼굴 + 한 줄 + [~에게 물어보기] */
function SectionCta({ id }: { id: ReportSectionId }) {
  const { cta } = sectionMeta(id);
  if (!cta) return null;
  const counselor = counselorOf(cta.personaId);
  return (
    <div className="flex items-center gap-3 rounded-card-small bg-primary-tint py-3 pr-3 pl-3.5">
      <Image src={characterSrc(counselor.character)} alt="" width={40} height={40} unoptimized className="shrink-0" />
      <p className="min-w-0 flex-1 text-chat">{cta.title}</p>
      <ChatCtaLink
        personaId={cta.personaId}
        sectionId={id}
        starterIndex={cta.starterIndex}
        className="inline-flex min-h-touch-min shrink-0 items-center rounded-pill bg-primary px-3.5 text-chat text-surface no-underline hover:bg-primary-hover hover:text-surface"
      >
        {ctaButtonLabel(cta.personaId)}
      </ChatCtaLink>
    </div>
  );
}

// ── 섹션 ─────────────────────────────────────────────────────────────────────

/** 꽃 도감 카드 = 한눈에 보는 나 (거울 카피) */
function FlowerHero({ data }: { data: ReportData }) {
  const { typeCode, flower, mirror } = data;
  return (
    <section data-section="mirror" data-report-hero aria-label={sectionMeta("mirror").title}>
      <Card radius="hero" className="flex flex-col gap-4 p-5">
        <div className="flex items-center justify-between">
          <SeasonBadge season={flower.season} />
          <span className="text-small text-text-sub">{sectionMeta("mirror").title}</span>
        </div>
        <div className="flex items-center gap-4">
          <FlowerCircle typeCode={typeCode} decorative />
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="flex flex-col gap-1">
              <span className="text-chat text-text-sub">{typeCode}</span>
              <span className="type-flower-name">{flower.name}</span>
            </h1>
            <p className="text-chat">{flower.line}</p>
          </div>
        </div>
        <p className="type-mirror text-balance">{mirror.headline}</p>
        <div className="flex flex-col gap-2.5">
          {mirror.lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      </Card>
    </section>
  );
}

function Population({ data }: { data: ReportData }) {
  return (
    <Section id="population">
      <p>{fill(reportSections.notices.population, { percent: data.populationPercent })}</p>
    </Section>
  );
}

function Strengths({ data }: { data: ReportData }) {
  return (
    <Section id="strengths">
      <ul className="flex flex-col gap-2">
        {data.strengths.map(({ title, description }) => (
          <li key={title}>
            <Card radius="small" className="flex flex-col gap-1 p-4">
              <ItemTitle>{title}</ItemTitle>
              <p className="text-chat">{description}</p>
            </Card>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Weaknesses({ data }: { data: ReportData }) {
  return (
    <Section id="weaknesses">
      <ul className="flex flex-col gap-2">
        {data.weaknesses.map(({ title, description, recovery }) => (
          <li key={title}>
            <Card radius="small" className="flex flex-col gap-2 p-4">
              <div className="flex flex-col gap-1">
                <ItemTitle>{title}</ItemTitle>
                <p className="text-chat">{description}</p>
              </div>
              <Hint>{recovery}</Hint>
            </Card>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Careers({ data }: { data: ReportData }) {
  const { workStyle, recommended, lessIdeal } = data.careers;
  return (
    <Section id="careers">
      <SubTitle>{subTitle("careers", "workStyle")}</SubTitle>
      <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-sage">
        {workStyle.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <SubTitle>{subTitle("careers", "recommended")}</SubTitle>
      <ul className="flex flex-col gap-2">
        {recommended.map(({ field, roles, reason }) => (
          <li key={field}>
            <Card radius="small" className="flex flex-col gap-1 p-4">
              <ItemTitle nested>{field}</ItemTitle>
              <p className="text-small text-text-sub">{roles.join(" · ")}</p>
              <p className="text-chat">{reason}</p>
            </Card>
          </li>
        ))}
      </ul>
      <SubTitle>{subTitle("careers", "lessIdeal")}</SubTitle>
      <ul className="flex flex-col gap-3">
        {lessIdeal.map(({ environment, reason }) => (
          <li key={environment} className="flex flex-col gap-0.5 border-l-2 border-line pl-3">
            <ItemTitle nested>{environment}</ItemTitle>
            <p className="text-chat">{reason}</p>
          </li>
        ))}
      </ul>
      <SectionCta id="careers" />
    </Section>
  );
}

function Romantic({ data }: { data: ReportData }) {
  return (
    <Section id="romantic">
      <p>{data.romantic.style}</p>
      <Hint>{data.romantic.advice}</Hint>
      <SectionCta id="romantic" />
    </Section>
  );
}

/** 누르면 다른 화면으로 간다는 표시 */
function ChevronRight() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0 text-text-sub"
    >
      <path d="M9 5l7 7-7 7" />
    </svg>
  );
}

function CompatPreview({ data }: { data: ReportData }) {
  return (
    <Section id="compatPreview">
      <ul className="flex flex-col gap-2">
        {data.compatPreview.map(({ typeCode, flower, levelLabel, line }) => (
          <li key={typeCode}>
            {/* 카드를 누르면 관계 상담사와의 대화로 가고, 이 카드의 유형이 상대 유형으로 정해진다 (user_flow_spec §8) */}
            <ChatCtaLink
              personaId={PARTNER_PERSONA}
              sectionId="compatPreview"
              partnerTypeCode={typeCode}
              className="flex flex-col gap-2.5 rounded-card-small bg-surface p-4 text-text no-underline hover:text-text"
            >
              <div className="flex items-center gap-3">
                <FlowerCircle typeCode={typeCode} size={48} decorative />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <h3 className="flex items-center gap-1.5">
                    <span className="font-display text-[16px] font-bold">{flower.name}</span>
                    <TypeChip typeCode={typeCode} />
                  </h3>
                  {/* 라벨은 모두 같은 모습이다. 궁합에 좋고 나쁨의 색을 두지 않는다 */}
                  <p className="text-small text-primary-hover">{levelLabel}</p>
                </div>
                <ChevronRight />
              </div>
              <p className="text-chat">{line}</p>
            </ChatCtaLink>
          </li>
        ))}
      </ul>
      <Notice>{reportSections.notices.compat}</Notice>
      <SectionCta id="compatPreview" />
    </Section>
  );
}

function SocialTips({ data }: { data: ReportData }) {
  return (
    <Section id="socialTips">
      <ul className="flex flex-col gap-2">
        {data.socialTips.map(({ scene, tip }) => (
          <li key={scene}>
            <Card radius="small" className="flex flex-col items-start gap-1.5 p-4">
              <h3 className="rounded-pill bg-primary-tint px-2.5 py-0.5 text-small text-primary-hover">{scene}</h3>
              <p className="text-chat">{tip}</p>
            </Card>
          </li>
        ))}
      </ul>
      <SectionCta id="socialTips" />
    </Section>
  );
}

function FamousPeople({ data }: { data: ReportData }) {
  return (
    <Section id="famousPeople">
      <ul className="grid grid-cols-2 gap-2">
        {data.famousPeople.map(({ name, field }) => (
          <li key={name}>
            <Card radius="small" className="flex h-full flex-col gap-0.5 px-4 py-3">
              <span className="font-display text-[16px] leading-[1.45] font-bold">{name}</span>
              <span className="text-small text-text-sub">{field}</span>
            </Card>
          </li>
        ))}
      </ul>
      <Notice>{reportSections.notices.famous}</Notice>
    </Section>
  );
}

function Growth({ data }: { data: ReportData }) {
  return (
    <Section id="growth">
      <p className="rounded-card bg-surface px-5 py-4.5 font-display text-[17px] leading-[1.6] font-bold">
        {data.growthMessage}
      </p>
      <SubTitle>{subTitle("growth", "growthAdvice")}</SubTitle>
      <ul className="flex flex-col gap-2">
        {data.growthAdvice.map(({ area, tip }) => (
          <li key={area}>
            <Card radius="small" className="flex flex-col gap-1 p-4">
              <ItemTitle nested>{area}</ItemTitle>
              <p className="text-chat">{tip}</p>
            </Card>
          </li>
        ))}
      </ul>
      <SectionCta id="growth" />
    </Section>
  );
}

/** 리포트 끝의 상담사 셋 + 면책 (report_spec §3.12) */
function FinalCta() {
  const { finalCta, notices } = reportSections;
  return (
    <Section id="finalCta" title={finalCta.title}>
      <ul className="flex flex-col gap-2">
        {finalCta.cards.map(({ personaId, summary }) => {
          const counselor = counselorOf(personaId as Parameters<typeof counselorOf>[0]);
          return (
            <li key={personaId}>
              <ChatCtaLink
                personaId={counselor.id}
                sectionId="finalCta"
                className="flex items-center gap-3 rounded-card-small bg-surface px-4 py-3 text-text no-underline hover:text-text"
              >
                <Image src={characterSrc(counselor.character)} alt="" width={48} height={48} unoptimized className="shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex items-baseline gap-1.5">
                    <span className="font-display text-[16px] font-bold">{counselor.name}</span>
                    <span className="text-small text-text-sub">{counselor.label}</span>
                  </span>
                  <span className="text-chat">{summary}</span>
                </span>
                <ChevronRight />
              </ChatCtaLink>
            </li>
          );
        })}
      </ul>
      <Notice>{notices.disclaimer}</Notice>
    </Section>
  );
}

/** 더 알아보기(접힘). 전문 용어는 여기서만 쓴다 (report_spec §2) */
function MoreInfo({ data }: { data: ReportData }) {
  return (
    <section data-section="moreInfo">
      <details className="group rounded-card-small bg-surface">
        <summary className="flex min-h-touch-min cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
          <h2 className="font-display text-[17px] leading-[1.4] font-bold">{sectionMeta("moreInfo").title}</h2>
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="shrink-0 text-text-sub transition-transform group-open:rotate-180"
          >
            <path d="M5 9l7 7 7-7" />
          </svg>
        </summary>
        <div className="flex flex-col gap-3 px-4 pb-4">
          <p className="text-chat">{data.introduction}</p>
          <h3 className="text-chat text-text-sub">{subTitle("moreInfo", "cognitiveStack")}</h3>
          <ol className="flex flex-wrap gap-1.5">
            {data.cognitiveStack.map((name) => (
              <li key={name} className="rounded-pill bg-primary-tint px-3 py-1 text-small">
                {name}
              </li>
            ))}
          </ol>
        </div>
      </details>
    </section>
  );
}
