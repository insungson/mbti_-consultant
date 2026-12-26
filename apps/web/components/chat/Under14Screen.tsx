import Image from "next/image";
import { AppHeader } from "@/components/AppHeader";
import { ButtonLink } from "@/components/Button";
import { TabBar } from "@/components/TabBar";
import { actionHref, actionText, type CrisisResource } from "@/lib/chatSafety";
import { characterSrc, flowCopy } from "@/lib/content";

/**
 * 만 14세 미만을 고른 기기의 상담 화면 (user_flow_spec §9, 시안 round3/04).
 * 상담 탭과 상담사 주소 모두 이 화면이다. 대화는 열리지 않고 API도 부르지 않는다.
 * 청소년상담 연락처는 누르면 바로 전화 · 문자로 이어진다.
 */
export function Under14Screen({ youth }: { youth: CrisisResource | null }) {
  const { under14 } = flowCopy;
  const actions = (youth?.actions ?? []).flatMap((action) => {
    const href = actionHref(action);
    return href && youth ? [{ href, text: actionText(youth, action) }] : [];
  });
  return (
    <>
      <AppHeader />
      <main className="flex flex-1 flex-col items-center justify-center gap-4 px-gutter py-8 text-center">
        <Image src={characterSrc("um")} alt="" width={84} height={84} unoptimized />
        <h1 className="font-display text-[22px] leading-[1.4] font-bold text-balance">{under14.title}</h1>
        <p className="text-[16px] leading-[1.7] text-text-sub">{under14.body}</p>
        {youth ? (
          <section
            aria-label={youth.name}
            className="flex w-full flex-col gap-2.5 rounded-card bg-surface p-4 text-left inset-ring-[1.5px] inset-ring-primary"
          >
            <div className="flex flex-col gap-0.5">
              <h2 className="font-display text-[17px] leading-[1.4] font-bold">{youth.name}</h2>
              <p className="text-small text-text-sub">{[youth.audience, youth.hours].filter(Boolean).join(" · ")}</p>
            </div>
            <p>{youth.contact}</p>
            {actions.length > 0 ? (
              <div className="flex gap-2">
                {actions.map(({ href, text }) => (
                  // 전화 · 문자 주소는 화면 이동이 아니므로 a 를 그대로 쓴다
                  <a
                    key={href}
                    href={href}
                    className="flex min-h-12 flex-1 items-center justify-center rounded-button bg-primary px-3 text-[16px] text-surface no-underline hover:bg-primary-hover hover:text-surface"
                  >
                    {text}
                  </a>
                ))}
              </div>
            ) : null}
          </section>
        ) : null}
        <ButtonLink href="/result" variant="secondary">
          {under14.reportButton}
        </ButtonLink>
      </main>
      <TabBar current="chat" />
    </>
  );
}
