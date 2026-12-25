import type { Metadata } from "next";
import { AppHeader } from "@/components/AppHeader";
import { ButtonLink } from "@/components/Button";
import { Notice } from "@/components/Notice";
import { flowCopy } from "@/lib/content";

// 없는 주소. 16유형이 아닌 유형 주소도 proxy.ts 가 이 화면으로 보낸다.
// 이 파일은 모든 화면에 함께 실리므로 서버 컴포넌트와 링크만 쓴다.
export const metadata: Metadata = { title: flowCopy.notFound.title };

export default function NotFound() {
  const { notFound, landing } = flowCopy;
  return (
    <>
      <AppHeader />
      <Notice title={notFound.title} lines={[notFound.body]}>
        <ButtonLink href="/">{notFound.homeButton}</ButtonLink>
        <ButtonLink href="/types" variant="secondary">
          {landing.typesCard.title}
        </ButtonLink>
      </Notice>
    </>
  );
}
