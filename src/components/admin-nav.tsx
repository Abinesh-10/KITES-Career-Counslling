"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Five sections; the pages within the current one appear on a second row. */
const SECTIONS = [
  { label: "Overview", pages: [{ href: "/admin", label: "Overview" }] },
  {
    label: "Appointments",
    pages: [
      { href: "/admin/calendar", label: "Calendar" },
      { href: "/admin/bookings", label: "Bookings" },
      { href: "/admin/requests", label: "Time requests" },
      { href: "/admin/counselling", label: "Services and timings" },
    ],
  },
  {
    label: "Students",
    pages: [{ href: "/admin/students", label: "Students" }, { href: "/admin/enquiries", label: "Enquiries" }],
  },
  {
    label: "Content",
    pages: [
      { href: "/admin/videos", label: "Videos" },
      { href: "/admin/resources", label: "Workbooks" },
      { href: "/admin/categories", label: "Categories" },
    ],
  },
  {
    label: "Revenue",
    pages: [{ href: "/admin/revenue", label: "Revenue" }, { href: "/admin/upi", label: "UPI payments" }],
  },
];

/** A small count, e.g. new enquiries. Hidden when zero. */
function Badge({ count, label }: { count: number; label: string }) {
  if (!count) return null;
  return (
    <span className="ml-1.5 inline-grid min-w-5 place-items-center rounded-full bg-danger px-1.5 text-[11px] font-extrabold leading-5 text-white">
      {count > 99 ? "99+" : count}<span className="sr-only"> {label}</span>
    </span>
  );
}

const BADGE_LABELS: Record<string, string> = {
  "/admin/enquiries": "new enquiries", "/admin/calendar": "students to look after", "/admin/upi": "UPI payments to check",
  "/admin/requests": "time requests to answer",
};

export function AdminNav({ badges = {} }: { badges?: Record<string, number> }) {
  const pathname = usePathname();
  const within = (href: string) => (href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));
  const current = SECTIONS.find((s) => s.pages.some((p) => within(p.href)));

  return (
    <div className="border-b border-line bg-surface">
      <nav aria-label="Administration">
        <ul className="container-page flex gap-1 overflow-x-auto">
          {SECTIONS.map((section) => (
            <li key={section.label}>
              <Link
                href={section.pages[0].href}
                aria-current={section === current ? "true" : undefined}
                className="block whitespace-nowrap border-b-[3px] border-transparent px-3 py-3.5 text-sm font-semibold text-muted hover:text-brand aria-[current=true]:border-lagoon aria-[current=true]:text-brand"
              >
                {section.label}
                <Badge count={section.pages.reduce((n, p) => n + (badges[p.href] ?? 0), 0)} label="waiting" />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {current && current.pages.length > 1 && (
        <nav aria-label={current.label} className="border-t border-line bg-wash">
          <ul className="container-page flex gap-2 overflow-x-auto py-2">
            {current.pages.map((page) => (
              <li key={page.href}>
                <Link
                  href={page.href}
                  aria-current={within(page.href) ? "page" : undefined}
                  className="block whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-semibold text-brand hover:bg-surface aria-[current=page]:bg-brand aria-[current=page]:text-white"
                >
                  {page.label}
                  <Badge count={badges[page.href] ?? 0} label={BADGE_LABELS[page.href] ?? "waiting"} />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
