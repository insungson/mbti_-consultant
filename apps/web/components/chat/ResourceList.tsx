import { actionHref, actionText, contactNote, type CrisisResource } from "@/lib/chatSafety";

/**
 * 상담 자원 목록 (user_flow_spec §10.3, 시안 round3/05). 위기 안내 카드와 [도움받을 곳] 창이 같이 쓴다.
 * 번호는 누르면 바로 전화 · 문자로 이어진다. 연결할 수 없는 안내(카카오톡 채널 등)는 글로만 보인다.
 * API 를 부르지 않는다 — 화면을 연 순간 이미 와 있는 목록이다.
 */
export function ResourceList({ resources }: { resources: readonly CrisisResource[] }) {
  return (
    <ul className="flex flex-col gap-2.5">
      {resources.map((resource, index) => {
        const actions = (resource.actions ?? []).flatMap((action) => {
          const href = actionHref(action);
          return href ? [{ href, text: actionText(resource, action) }] : [];
        });
        // 버튼이 없으면 연락처를 글로 적는다. 버튼이 있어도 버튼으로 전할 수 없는 안내(카카오톡 채널 이름)는 적는다
        const note = actions.length === 0 ? resource.contact : contactNote(resource);
        return (
          <li key={resource.name} className={`flex flex-col gap-1 ${index > 0 ? "border-t border-line pt-2.5" : ""}`}>
            <div className="flex items-center gap-2">
              <div className="flex min-w-0 flex-1 flex-col gap-px">
                <span className="leading-[1.4]">{resource.name}</span>
                <span className="text-caption text-text-sub">{resource.use}</span>
              </div>
              {actions.length > 0 ? (
                <div className="flex shrink-0 gap-1.5">
                  {actions.map(({ href, text }) => (
                    // 전화 · 문자 주소는 화면 이동이 아니므로 a 를 그대로 쓴다
                    <a
                      key={href}
                      href={href}
                      className="flex min-h-touch-min items-center rounded-pill bg-primary px-3 text-chat whitespace-nowrap text-surface no-underline hover:bg-primary-hover hover:text-surface"
                    >
                      {text}
                    </a>
                  ))}
                </div>
              ) : null}
            </div>
            {note ? <p className="text-caption text-text-sub">{note}</p> : null}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * 위기 안내 카드 (design_spec §4: 계절 · 유형과 관계없이 한 가지 모습 — 흰 바탕 + 잎색 1.5px 테두리).
 * 그 답변 바로 아래에 뜬다. 모델의 답변 내용과 상관없이 언제나 같은 내용이다.
 */
export function CrisisCard({
  title,
  body,
  resources,
}: {
  title: string;
  body: string;
  resources: readonly CrisisResource[];
}) {
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-3 rounded-card bg-surface p-4 inset-ring-[1.5px] inset-ring-primary"
    >
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-[18px] leading-[1.4] font-bold">{title}</h2>
        <p className="text-small text-text-sub">{body}</p>
      </div>
      <ResourceList resources={resources} />
    </section>
  );
}
