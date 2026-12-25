"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { fill, flowCopy, getFlower } from "@/lib/content";
import { typePath } from "@/lib/resultView";
import { track } from "@/lib/track";

const MESSAGE_MS = 3000;

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 권한이 없으면 아래 방법으로 한 번 더 해 본다
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const copied = document.execCommand("copy");
    area.remove();
    return copied;
  } catch {
    return false;
  }
}

/**
 * [결과 공유하기] (user_flow_spec §7.3). 공유하는 것은 유형 페이지 링크뿐이다 — 개인 수치(축 %)는 넣지 않는다.
 * 기기의 공유 창을 쓸 수 있으면 그것을 열고, 아니면 링크를 복사한 뒤 알려 준다.
 */
export function ShareButton({ typeCode, variant = "primary" }: { typeCode: string; variant?: "primary" | "secondary" }) {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const { share } = flowCopy;

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function show(text: string) {
    setMessage(text);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMessage(null), MESSAGE_MS);
  }

  async function handleClick() {
    const url = new URL(typePath(typeCode), window.location.origin).toString();
    if (typeof navigator.share === "function") {
      track("share_click", { method: "share" });
      try {
        await navigator.share({
          title: fill(share.shareTitle, { nickname: getFlower(typeCode).name, typeCode }),
          text: share.shareText,
          url,
        });
        return;
      } catch (error) {
        // 사용자가 공유 창을 닫은 것이면 그대로 둔다. 그 밖의 실패는 링크 복사로 넘어간다
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    } else {
      track("share_click", { method: "copy" });
    }
    show((await copyText(url)) ? share.copied : share.copyFailed);
  }

  return (
    <div className="flex flex-col">
      <Button variant={variant} onClick={handleClick}>
        {share.button}
      </Button>
      <p role="status" className={`text-center text-chat text-text-sub ${message ? "pt-2" : ""}`}>
        {message}
      </p>
    </div>
  );
}
