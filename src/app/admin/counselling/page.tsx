import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage } from "@/components/admin-ui";
import { StatusBadge } from "@/components/ui";
import { adminDb, must } from "@/lib/data/admin";
import { formatPrice } from "@/lib/format";

export const metadata: Metadata = { title: "Counselling" };

export default async function AdminCounselling() {
  const db = await adminDb();
  const services = must(
    await db.from("counselling_services").select("id, type, category, title, price_paise, duration_minutes, default_capacity, is_active").order("created_at"),
  );
  return (
    <AdminPage
      title="Services and timings"
      intro="Choose a service to see its timings, add more or change its fee."
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/counselling/new?type=individual" className="btn btn-primary btn-sm"><Plus aria-hidden size={15} /> New one-to-one</Link>
          <Link href="/admin/counselling/new?type=group" className="btn btn-outline btn-sm"><Plus aria-hidden size={15} /> New group</Link>
        </div>
      }
    >
      {!services.length ? (
        <p className="panel px-4 py-6 text-sm text-muted">No services yet. Create one with the buttons above.</p>
      ) : (
        <ul className="panel">
          {services.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-4 border-b border-line p-5 last:border-b-0">
              <div className="min-w-0">
                <h2 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-lg font-bold">
                  <span className="break-words">{s.title}</span>
                  <StatusBadge status={s.is_active ? "active" : "hidden"} />
                </h2>
                <p className="mt-1 text-sm text-muted">
                  {s.category === "assessment" ? "Assessment" : "Counselling"} · {s.type === "group" ? `Group, ${s.default_capacity} seats` : "One-to-one"} · {s.duration_minutes} min · {formatPrice(s.price_paise)}
                </p>
              </div>
              <Link href={`/admin/counselling/${s.id}`} className="btn btn-outline btn-sm">
                Manage<span className="sr-only"> {s.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AdminPage>
  );
}
