"use client";

import { AppHeader } from "@/components/AppHeader";
import { Button, ButtonLink } from "@/components/Button";
import { Notice } from "@/components/Notice";
import { flowCopy } from "@/lib/content";

// 화면을 그리다 예상하지 못한 오류가 났을 때. 오류 내용은 화면에 보이지 않고 밖으로 보내지도 않는다.
export default function ErrorScreen({ retry }: { error: unknown; retry: () => void }) {
  const { errorScreen } = flowCopy;
  return (
    <>
      <AppHeader />
      <Notice title={errorScreen.title} lines={[errorScreen.body]}>
        <Button onClick={() => retry()}>{errorScreen.retryButton}</Button>
        <ButtonLink href="/" variant="secondary">
          {errorScreen.homeButton}
        </ButtonLink>
      </Notice>
    </>
  );
}
