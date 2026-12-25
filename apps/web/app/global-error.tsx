"use client";

import { Button, ButtonLink } from "@/components/Button";
import { Notice } from "@/components/Notice";
import { flowCopy } from "@/lib/content";
import { fontVariables } from "./fonts";
import "./globals.css";

// 화면 틀(layout.tsx)까지 그리지 못했을 때. 틀을 대신하므로 <html> · <body> · 글꼴 · 전역 스타일을 직접 싣는다.
// 그 밖의 오류는 error.tsx 가 받는다.
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  const { errorScreen, brand } = flowCopy;
  return (
    <html lang="ko" className={fontVariables}>
      <body>
        <title>{`${errorScreen.title} · ${brand.name}`}</title>
        <div className="mx-auto flex min-h-dvh w-full max-w-app flex-col bg-bg">
          <Notice title={errorScreen.title} lines={[errorScreen.body]}>
            <Button onClick={() => retry()}>{errorScreen.retryButton}</Button>
            <ButtonLink href="/" variant="secondary">
              {errorScreen.homeButton}
            </ButtonLink>
          </Notice>
        </div>
      </body>
    </html>
  );
}
