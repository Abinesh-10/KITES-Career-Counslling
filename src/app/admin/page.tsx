import Link from "next/link";
import { AdminPage, Table } from "@/components/admin-ui";
import { SetupChecklist } from "@/components/setup-checklist";
import { Notice, StatusBadge } from "@/components/ui";
import { adminDb, must } from "@/lib/data/admin";
import { getClosures, getLookAfter } from "@/lib/data/availability";
import { formatDate, formatDateTime, formatPrice } from "@/lib/format";
import { isAdminDbConfigured } from "@/lib/env.server";

export default async function AdminOverview() {
  if (!isAdminDbConfigured()) return null;
  const db = await adminDb();
  const [overview, payments, students, bookings, enquiries, closures] = await Promise.all([
    db.rpc("admin_overview"),
    db.from("payments").select("id, description, amount_paise, status, created_at, student:profiles(full_name, email)").order("created_at", { ascending: false }).limit(8),
    db.from("profiles").select("id, full_name, email, created_at").eq("role", "student").order("created_at", { ascending: false }).limit(6),
    db.from("counselling_bookings")
      .select("id, student:profiles(full_name, email), slot:counselling_slots!inner(starts_at, status, service:counselling_services(title))")
      .eq("status", "confirmed").eq("slot.status", "open").gte("slot.starts_at", new Date().toISOString()).limit(100),
    db.from("enquiries").select("id", { count: "exact", head: true }).eq("status", "new"),
    getClosures(db),
  ]);
  const lookAfter = await getLookAfter(db, closures.closed);
  if (enquiries.error) throw new Error("Could not load enquiries.");
  const stats = must(overview);
  /* eslint-disable @typescript-eslint/no-explicit-any -- untyped nested joins */
  const upcoming = (must(bookings) as any[]).sort((a, b) => a.slot.starts_at.localeCompare(b.slot.starts_at)).slice(0, 6);
  const recent = must(payments) as any[];
  /* eslint-enable @typescript-eslint/no-explicit-any */
  const joined = must(students);

  return (
    <AdminPage title="Overview" intro="Figures come directly from the database.">
      {lookAfter.length > 0 && (
        <Notice tone="error" className="mb-6">
          <strong>{lookAfter.length} {lookAfter.length === 1 ? "student has a session" : "students have sessions"} at a time you are not available.</strong>{" "}
          Move {lookAfter.length === 1 ? "it" : "them"} to a new time and let {lookAfter.length === 1 ? "the student" : "them"} know.{" "}
          <Link href="/admin/calendar" className="text-link">Open the calendar</Link>
        </Notice>
      )}
      <SetupChecklist />
      {Boolean(enquiries.count) && (
        <Notice className="mb-6">
          {enquiries.count} new counselling {enquiries.count === 1 ? "enquiry is" : "enquiries are"} waiting.{" "}
          <Link href="/admin/enquiries?status=new" className="text-link">View</Link>
        </Notice>
      )}
      {stats.needs_refund > 0 && (
        <Notice tone="warn" className="mb-6">
          {stats.needs_refund} payment{stats.needs_refund === 1 ? " needs" : "s need"} a refund.{" "}
          <Link href="/admin/revenue?status=needs_refund" className="text-link">Review</Link>
        </Notice>
      )}
      <dl className="panel grid grid-cols-2 divide-line lg:grid-cols-4 lg:divide-x">
        {[
          ["Verified revenue", formatPrice(stats.revenue_paise), "/admin/revenue"],
          ["Active video purchases", stats.purchases, "/admin/revenue"],
          ["Registered students", stats.students, "/admin/students"],
          ["Videos", `${stats.videos} (${stats.published_videos} on sale)`, "/admin/videos"],
        ].map(([label, value, href]) => (
          <div key={label as string} className="p-5">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-1">
              <Link href={href as string} className="font-display text-2xl font-extrabold text-brand hover:text-lagoon">{value}</Link>
            </dd>
          </div>
        ))}
      </dl>

      <section className="mt-10">
        <h2 className="mb-3 text-lg font-bold">Upcoming counselling bookings</h2>
        <Table head={["Session", "Student", "When"]} count={upcoming.length} empty="No confirmed bookings are coming up.">
          {upcoming.map((b) => (
            <tr key={b.id}>
              <td data-label="Session" className="font-semibold">{b.slot.service.title}</td>
              <td data-label="Student">{b.student?.full_name || b.student?.email}</td>
              <td data-label="When">{formatDateTime(b.slot.starts_at)}</td>
            </tr>
          ))}
        </Table>
      </section>

      <div className="mt-10 grid gap-10 lg:grid-cols-[1.6fr_1fr]">
        <section>
          <h2 className="mb-3 text-lg font-bold">Recent transactions</h2>
          <Table head={["Item", "Amount", "Status"]} count={recent.length} empty="No transactions yet.">
            {recent.map((p) => (
              <tr key={p.id}>
                <td data-label="Item"><span><span className="block font-semibold">{p.description}</span><span className="text-xs text-muted">{p.student?.email} · {formatDate(p.created_at)}</span></span></td>
                <td data-label="Amount">{formatPrice(p.amount_paise)}</td>
                <td data-label="Status"><StatusBadge status={p.status} /></td>
              </tr>
            ))}
          </Table>
        </section>
        <section>
          <h2 className="mb-3 text-lg font-bold">Recent registrations</h2>
          <Table head={["Student", "Joined"]} count={joined.length} empty="No students have registered yet.">
            {joined.map((s) => (
              <tr key={s.id}>
                <td data-label="Student"><Link className="text-link" href={`/admin/students/${s.id}`}>{s.full_name || s.email}</Link></td>
                <td data-label="Joined">{formatDate(s.created_at)}</td>
              </tr>
            ))}
          </Table>
        </section>
      </div>
    </AdminPage>
  );
}
