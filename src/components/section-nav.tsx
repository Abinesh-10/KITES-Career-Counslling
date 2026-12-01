"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavItem } from "@/components/nav-menu";

export function SectionNav({ items, label, root }: { items: NavItem[]; label: string; root: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="border-b border-line bg-surface">
      <ul className="container-page flex gap-1 overflow-x-auto">
        {items.map((item) => {
          const current = item.href === root ? pathname === root : pathname.startsWith(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={current ? "page" : undefined}
                className="block whitespace-nowrap border-b-[3px] border-transparent px-3 py-3.5 text-sm font-semibold text-muted hover:text-brand aria-[current=page]:border-lagoon aria-[current=page]:text-brand"
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
