import Link from "next/link";
import { Notice, PageHeader } from "@/components/ui";

export type LegalSection = { title: string; paragraphs?: string[]; points?: string[] };

const POLICIES = [
  { href: "/privacy", label: "Privacy policy" },
  { href: "/terms", label: "Terms and course access" },
  { href: "/refund-policy", label: "Refunds and cancellations" },
  { href: "/delivery", label: "Delivery" },
];

const anchor = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

type Props = { path: string; title: string; summary: string; sections: LegalSection[]; draft?: boolean };

/**
 * Policy pages. Set `draft` to false only after Kitez and a legal adviser have
 * approved the wording, including the proposed time limits.
 */
export function LegalPage({ path, title, summary, sections, draft = true }: Props) {
  return (
    <>
      <PageHeader title={title} intro={summary} />
      <div className="container-page py-10">
        <nav aria-label="Policies" className="flex flex-wrap gap-x-7 border-b border-line-strong">
          {POLICIES.map((policy) => (
            <Link
              key={policy.href} href={policy.href} aria-current={policy.href === path ? "page" : undefined}
              className="border-b-[3px] border-transparent py-3 text-sm font-bold text-muted hover:text-brand aria-[current=page]:border-coral aria-[current=page]:text-brand"
            >
              {policy.label}
            </Link>
          ))}
        </nav>
        {draft && (
          <Notice tone="warn" className="mt-6">Draft for approval. This wording takes effect only once Kitez and a legal adviser approve it.</Notice>
        )}
        <div className="mt-10 grid gap-12 lg:grid-cols-[15rem_minmax(0,44rem)]">
          <nav aria-label="On this page" className="lg:sticky lg:top-24 lg:self-start">
            <p className="text-sm font-bold">On this page</p>
            <ol className="mt-2">
              {sections.map((section, index) => (
                <li key={section.title}>
                  <a href={`#${anchor(section.title)}`} className="flex gap-2 py-1.5 text-sm text-muted hover:text-lagoon">
                    <span aria-hidden className="w-5 shrink-0">{index + 1}.</span>{section.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          <div>
            {sections.map((section, index) => (
              <section key={section.title} id={anchor(section.title)} className="scroll-mt-24 border-t border-line py-7 first:border-t-0 first:pt-0">
                <h2 className="text-xl font-extrabold">{index + 1}. {section.title}</h2>
                {section.paragraphs?.map((p) => <p key={p} className="mt-3 leading-8">{p}</p>)}
                {section.points && (
                  <ul className="mt-3 list-disc space-y-2 pl-5 leading-8 marker:text-coral">
                    {section.points.map((point) => <li key={point}>{point}</li>)}
                  </ul>
                )}
              </section>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
