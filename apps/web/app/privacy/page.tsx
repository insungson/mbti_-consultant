import type { Metadata } from "next";
import { AppHeader } from "@/components/AppHeader";
import { ButtonLink } from "@/components/Button";
import { Card } from "@/components/Card";
import { privacy } from "@/lib/privacy";
import { NO_INDEX, sharePreview } from "@/lib/site";

// 개인정보 안내 (docs/plan/user_flow_spec.md §11, stage3_plan.md 3-5). 본문은 data/privacy.json 에 있다.
// 법률 검토를 받기 전(초안)에는 검색에서 빼고 맨 위에 초안이라고 알린다.
export const metadata: Metadata = privacy.reviewed
  ? { title: privacy.title, ...sharePreview({ title: privacy.title, path: "/privacy" }) }
  : { title: privacy.title, robots: NO_INDEX };

function Items({ items }: { items: { id: string; text: string }[] }) {
  return (
    <ul className="flex list-disc flex-col gap-2 pl-5 marker:text-line">
      {items.map((item) => (
        <li key={item.id}>{item.text}</li>
      ))}
    </ul>
  );
}

export default function PrivacyPage() {
  return (
    <>
      <AppHeader />
      <main className="flex flex-1 flex-col gap-5 px-gutter pt-4 pb-[max(28px,env(safe-area-inset-bottom))]">
        <div className="flex flex-col gap-1.5">
          <h1 className="type-screen-title">{privacy.title}</h1>
          <p className="text-caption text-text-sub">{privacy.updated}</p>
          {!privacy.reviewed && <p className="rounded-card-small bg-primary-tint px-3.5 py-2.5 text-small">{privacy.draftNotice}</p>}
        </div>

        <Card className="flex flex-col gap-2.5 px-4 py-4.5">
          <h2 className="font-display text-[18px] font-bold">{privacy.summary.title}</h2>
          <Items items={privacy.summary.items} />
        </Card>

        {privacy.sections.map((section) => (
          <section key={section.id} aria-labelledby={`privacy-${section.id}`} className="flex flex-col gap-2.5">
            <h2 id={`privacy-${section.id}`} className="font-display text-[18px] font-bold">
              {section.title}
            </h2>
            {section.lead && <p className="text-text-sub">{section.lead}</p>}
            {section.entries && (
              <dl className="flex flex-col gap-2">
                {section.entries.map((entry) => (
                  <Card key={entry.id} radius="small" className="flex flex-col gap-1 px-4 py-3.5">
                    <dt className="font-bold">{entry.what}</dt>
                    <dd className="text-text-sub">{entry.why}</dd>
                    <dd className="text-small text-text-sub">{entry.remove}</dd>
                  </Card>
                ))}
              </dl>
            )}
            <Items items={section.items} />
          </section>
        ))}

        {privacy.contact && (
          <section aria-labelledby="privacy-contact" className="flex flex-col gap-2.5">
            <h2 id="privacy-contact" className="font-display text-[18px] font-bold">
              {privacy.contact.title}
            </h2>
            <p>{privacy.contact.body}</p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              <dt className="text-text-sub">{privacy.contact.operatorLabel}</dt>
              <dd>{privacy.contact.operator}</dd>
              <dt className="text-text-sub">{privacy.contact.emailLabel}</dt>
              <dd>
                <a href={`mailto:${privacy.contact.email}`}>{privacy.contact.email}</a>
              </dd>
            </dl>
          </section>
        )}

        <div className="mt-2">
          <ButtonLink href="/" variant="secondary">
            {privacy.homeButton}
          </ButtonLink>
        </div>
      </main>
    </>
  );
}
