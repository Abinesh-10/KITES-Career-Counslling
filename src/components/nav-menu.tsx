"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export type NavItem = { href: string; label: string; /** other pages that belong to this item */ also?: string[] };

const isActive = (pathname: string, { href, also = [] }: NavItem) =>
  pathname === href
  || (href !== "/" && href !== "/admin" && pathname.startsWith(`${href}/`))
  || also.some((path) => pathname === path || pathname.startsWith(`${path}/`));

export function DesktopNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="hidden items-center gap-5 min-[1200px]:flex">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={isActive(pathname, item) ? "page" : undefined}
          className="relative whitespace-nowrap py-2 text-sm font-semibold text-ink transition-colors after:absolute after:-bottom-1 after:left-1/2 after:size-1.5 after:-translate-x-1/2 after:rotate-45 hover:text-lagoon aria-[current=page]:text-brand aria-[current=page]:after:bg-coral"
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

export function MobileNav({ items, footer }: { items: NavItem[]; footer: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);

  // close after navigating
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="min-[1200px]:hidden">
      <button
        type="button"
        className="grid size-11 place-items-center rounded-sm border border-line-strong bg-surface text-brand"
        aria-expanded={open}
        aria-controls="mobile-menu"
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <X size={20} /> : <Menu size={20} />}
      </button>
      {open && (
        <div id="mobile-menu" className="fixed inset-x-0 bottom-0 top-[4.5rem] z-40 flex flex-col overflow-y-auto bg-paper px-5 pb-8">
          <nav aria-label="Main">
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                aria-current={isActive(pathname, item) ? "page" : undefined}
                className="flex min-h-14 items-center border-b border-line font-display text-lg font-bold text-brand aria-[current=page]:text-lagoon"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="mt-auto grid gap-3 pt-8">{footer}</div>
        </div>
      )}
    </div>
  );
}
