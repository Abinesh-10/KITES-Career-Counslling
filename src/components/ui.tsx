/** Small server-safe building blocks shared by public, student and admin pages. */
import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import { KiteString, Patang } from "@/components/patang";

export function PageHeader({
  title, intro, actions,
}: { title: string; intro?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="overflow-hidden bg-sand">
      <div className="container-page flex flex-col gap-6 pt-12 sm:pt-16 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <h1 className="rise text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl">{title}</h1>
          {intro && <p className="rise mt-5 text-lg leading-8 text-ink/80" style={{ "--d": "0.14s" } as React.CSSProperties}>{intro}</p>}
        </div>
        {actions}
      </div>
      {/* the string leads across the page to a kite */}
      <div aria-hidden className="relative mt-4 h-16">
        <KiteString className="header-string absolute bottom-2 left-0 h-10 w-[calc(100%-5.5rem)] text-brand/45" />
        <Patang className="header-kite absolute right-12 top-0 h-14 w-12 rotate-[16deg]" />
      </div>
    </div>
  );
}

export function EmptyState({
  title, children, action,
}: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-5 border-y border-brand/20 py-8">
      <Patang className="h-12 w-10 shrink-0 rotate-[16deg] opacity-90" />
      <div className="max-w-md">
        <h3 className="text-lg font-bold">{title}</h3>
        {children && <div className="mt-2 text-sm leading-6 text-muted">{children}</div>}
        {action && <div className="mt-5">{action}</div>}
      </div>
    </div>
  );
}

const NOTICE = {
  info: { className: "border-turquoise/40 bg-wash text-brand", Icon: Info },
  success: { className: "border-lagoon/40 bg-wash text-brand", Icon: CheckCircle2 },
  warn: { className: "border-warn/30 bg-warn-wash text-warn", Icon: AlertCircle },
  error: { className: "border-danger/30 bg-danger-wash text-danger", Icon: AlertCircle },
};

export function Notice({
  tone = "info", children, className = "",
}: { tone?: keyof typeof NOTICE; children: React.ReactNode; className?: string }) {
  const { className: toneClass, Icon } = NOTICE[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex gap-3 rounded-sm border px-4 py-3 text-sm leading-6 ${toneClass} ${className}`}>
      <Icon aria-hidden size={18} className="mt-0.5 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

const GOOD = ["paid", "confirmed", "completed", "ready", "published", "active", "open", "approved"];
const BAD = ["failed", "cancelled", "expired", "revoked", "needs_refund", "declined"];
const LABELS: Record<string, string> = {
  created: "Not completed", needs_refund: "Refund due", held: "Awaiting payment", none: "No video", awaiting: "Waiting for approval",
};

export function StatusBadge({ status }: { status: string }) {
  const tone = GOOD.includes(status)
    ? "bg-wash text-lagoon"
    : BAD.includes(status)
      ? "bg-danger-wash text-danger"
      : "bg-warn-wash text-warn";
  const label = LABELS[status] ?? status.charAt(0).toUpperCase() + status.slice(1);
  return <span className={`inline-block whitespace-nowrap rounded-sm px-2 py-0.5 text-xs font-semibold ${tone}`}>{label}</span>;
}

/** Two ticks showing how many completed views are left. */
export function ViewAllowance({ remaining, total }: { remaining: number; total: number }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <span aria-hidden className="flex gap-1">
        {Array.from({ length: Math.min(total, 6) }, (_, i) => (
          <span key={i} className={`h-1.5 w-5 ${i < remaining ? "bg-lagoon" : "bg-line-strong"}`} />
        ))}
      </span>
      <span className="font-semibold text-brand">
        {remaining} of {total} {total === 1 ? "view" : "views"} left
      </span>
    </span>
  );
}

export function LoadingBlock({ label = "Loading" }: { label?: string }) {
  return (
    <div className="container-page min-h-[100svh] py-12" role="status" aria-live="polite">
      <span className="sr-only">{label}…</span>
      <div aria-hidden className="animate-pulse space-y-4">
        <div className="h-8 w-2/5 bg-line" />
        <div className="h-4 w-3/5 bg-line" />
        <div className="mt-8 h-40 bg-sand" />
        <div className="h-40 bg-sand" />
      </div>
    </div>
  );
}
