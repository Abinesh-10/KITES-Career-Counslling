import Link from "next/link";
import type { Category } from "@/lib/data/categories";

/**
 * The Programmes area has two sides: exploring careers by stream, and the videos for each stream.
 * One tab bar ties them together, so the Explore careers page lives inside Programmes.
 */
export function ProgrammesTabs({ categories, current }: { categories: Category[]; current: string }) {
  const tabs = [
    { key: "explore", href: "/explore-careers", label: "Explore careers" },
    { key: "all", href: "/programmes", label: "All videos" },
    ...categories.map((c) => ({
      key: c.slug,
      href: `/programmes/${c.slug}`,
      label: `${c.slug === "designing" ? c.name : c.code} videos`,
    })),
  ];
  return (
    <div className="border-b border-line bg-surface">
      <nav aria-label="Programmes" className="container-page flex items-center gap-6 overflow-x-auto">
        {tabs.map((tab, index) => (
          <span key={tab.key} className="flex items-center gap-6">
            <Link
              href={tab.href}
              aria-current={tab.key === current ? "page" : undefined}
              className="relative whitespace-nowrap py-3.5 text-sm font-semibold text-muted after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:origin-left after:scale-x-0 after:bg-lagoon hover:text-brand hover:after:scale-x-100 aria-[current=page]:text-brand aria-[current=page]:after:scale-x-100 motion-safe:after:transition-transform motion-safe:after:duration-300"
            >
              {tab.label}
            </Link>
            {index === 0 && <span aria-hidden className="h-5 w-px bg-line-strong" />}
          </span>
        ))}
      </nav>
    </div>
  );
}
