import { BrandMark } from "@/components/brand-mark";
import { Patang } from "@/components/patang";
import { Notice } from "@/components/ui";
import { brand } from "@/lib/brand";
import { isSupabaseConfigured } from "@/lib/env";

export function AuthShell({
  title, intro, children, footer,
}: { title: string; intro: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="grid flex-1 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <aside className="relative isolate hidden flex-col justify-between overflow-hidden bg-brand p-12 text-white lg:flex">
        {/* a few kites drifting in the sky behind the words */}
        {[["12%", "60%", "9s", "0s"], ["70%", "26%", "11s", "-3s"], ["38%", "82%", "13s", "-6s"]].map(([x, y, time, delay], i) => (
          <span key={i} aria-hidden className="sky-kite" style={{ "--x": x, "--y": y, "--time": time, "--delay": delay } as React.CSSProperties}>
            <Patang onDark className={i === 1 ? "h-12 w-10" : "h-9 w-8"} />
          </span>
        ))}
        <BrandMark inverted />
        <div className="max-w-sm border-t-2 border-turquoise pt-6">
          <p className="font-display text-3xl font-bold leading-snug">{brand.tagline}</p>
          <p className="mt-4 text-sm leading-6 text-white/70">
            {brand.supportingLine}
          </p>
        </div>
        <p className="text-xs text-white/50">© {new Date().getFullYear()} {brand.fullName}</p>
      </aside>
      <main id="main" className="flex flex-col px-5 py-8 sm:px-10 lg:justify-center">
        <div className="mb-10 lg:hidden"><BrandMark /></div>
        <div className="mx-auto w-full max-w-md">
          <h1 className="text-3xl font-extrabold">{title}</h1>
          <p className="mt-3 text-sm leading-6 text-muted">{intro}</p>
          {!isSupabaseConfigured && (
            <Notice tone="warn" className="mt-6">
              Accounts are not connected yet. Add the Supabase settings to enable this form.
            </Notice>
          )}
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-8 border-t border-line pt-5 text-sm text-muted">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
