import scoringJson from "@data/scoring.json";
import { selfSelectedResult, type ScoringFile } from "@repo/core/assessment";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Report } from "@/components/report/Report";
import { fill, flowCopy, getFlower, isTypeCode } from "@/lib/content";
import { REPORT_TYPE_CODES, getReport } from "@/lib/report";

// 공개 유형 페이지: 공유 링크의 목적지이자 둘러보기 화면 (user_flow_spec §7.4). 16유형을 미리 만들어 둔다.
// 내 결과와 같은 리포트를 쓰고, 위쪽 배너가 있고 성향 스펙트럼이 없다.
// 이 화면은 통째로 주소의 값(유형 코드)에 달려 있어, 링크끼리 나눠 쓸 화면 틀이 없다.
// 그래서 "이동이 바로 그려지는지" 검사에서 뺀다(개발 서버의 안내만 끈다). 화면은 그대로 미리 만들어진다.
export const instant = false;

export function generateStaticParams() {
  return REPORT_TYPE_CODES.map((code) => ({ code }));
}

export async function generateMetadata({ params }: PageProps<"/types/[code]">): Promise<Metadata> {
  const { code } = await params;
  if (!isTypeCode(code)) return {};
  const title = fill(flowCopy.share.shareTitle, { nickname: getFlower(code).name, typeCode: code });
  const description = getReport(code).mirror.headline;
  return { title, description, openGraph: { title, description } };
}

export default async function TypePage({ params }: PageProps<"/types/[code]">) {
  const { code } = await params;
  // 16유형이 아닌 주소는 proxy.ts 가 먼저 거른다. 여기는 마지막 확인이다
  if (!isTypeCode(code)) notFound();
  // [이 유형으로 보기]로 저장할 결과. 고른 시각은 브라우저에서 붙인다
  const { typeCode, source, scoringVersion } = selfSelectedResult(code, scoringJson as unknown as ScoringFile, "");
  return <Report data={getReport(code)} variant="public" selfResult={{ typeCode, source, scoringVersion }} />;
}
