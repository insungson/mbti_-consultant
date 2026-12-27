import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Report } from "@/components/report/Report";
import { flowCopy, isTypeCode } from "@/lib/content";
import { REPORT_TYPE_CODES, getReport } from "@/lib/report";
import { NO_INDEX } from "@/lib/site";

// 내 결과 리포트 (design_spec §5.4 · §5.5). 유형마다 한 쪽씩 미리 만들어 둔다.
// 주소에는 유형 코드만 있다. 성향 스펙트럼(개인 수치)은 기기 저장 값을 브라우저에서 읽어 그린다.
// 같은 내용의 공개 페이지(/types/[code])가 있으므로 검색에는 올리지 않는다.
export const metadata: Metadata = { title: flowCopy.nav.result, robots: NO_INDEX };

// 이 화면은 통째로 주소의 값(유형 코드)에 달려 있어, 링크끼리 나눠 쓸 화면 틀이 없다.
// 그래서 "이동이 바로 그려지는지" 검사에서 뺀다(개발 서버의 안내만 끈다). 화면은 그대로 미리 만들어진다.
export const instant = false;

export function generateStaticParams() {
  return REPORT_TYPE_CODES.map((code) => ({ code }));
}

export default async function MyResultPage({ params }: PageProps<"/result/[code]">) {
  const { code } = await params;
  // 16유형이 아닌 주소는 proxy.ts 가 먼저 거른다. 여기는 마지막 확인이다
  if (!isTypeCode(code)) notFound();
  return <Report data={getReport(code)} variant="mine" />;
}
