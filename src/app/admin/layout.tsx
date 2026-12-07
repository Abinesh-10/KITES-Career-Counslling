import type { Metadata } from "next";
import Link from "next/link";
import { signOut } from "@/app/actions/auth";
import { AdminNav } from "@/components/admin-nav";
import { BrandMark } from "@/components/brand-mark";
import { Notice } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { adminDb } from "@/lib/data/admin";
import { getClosures, getLookAfter } from "@/lib/data/availability";
import { isAdminDbConfigured } from "@/lib/env.server";

export const metadata: Metadata = { title: { default: "Administration", template: "%s · Admin" }, robots: { index: false } };

/** Counts shown on the menu: things waiting for the counsellor. A failed count just hides its badge. */
async function waiting(): Promise<Record<string, number>> {
  if (!isAdminDbConfigured()) return {};
  try {
    const db = await adminDb();
    const [enquiries, closures, upi, requests] = await Promise.all([
      db.from("enquiries").select("id", { count: "exact", head: true }).eq("status", "new"),
      getClosures(db),
      db.from("upi_claims").select("id", { count: "exact", head: true }).eq("status", "pending"),
      db.from("time_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    ]);
    const lookAfter = await getLookAfter(db, closures.closed);
    return { "/admin/enquiries": enquiries.count ?? 0, "/admin/calendar": lookAfter.length, "/admin/upi": upi.count ?? 0, "/admin/requests": requests.count ?? 0 };
  } catch {
    return {};
  }
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  const badges = await waiting();
  return (
    <>
      <header className="border-b-[3px] border-brand bg-surface">
        <div className="container-page flex min-h-[4.5rem] flex-wrap items-center justify-between gap-3 py-3">
          <BrandMark href="/admin" />
          <div className="flex items-center gap-2">
            <Link href="/" className="btn btn-outline btn-sm">View website</Link>
            <Link href="/admin/settings" className="btn btn-sm text-brand">Settings</Link>
            <form action={signOut}><button className="btn btn-sm text-brand">Log out</button></form>
          </div>
        </div>
      </header>
      <AdminNav badges={badges} />
      <main id="main" className="flex-1">
        {isAdminDbConfigured() ? children : (
          <div className="container-page py-10">
            <Notice tone="warn">Set SUPABASE_SERVICE_ROLE_KEY on the server to use the admin panel.</Notice>
          </div>
        )}
      </main>
    </>
  );
}
