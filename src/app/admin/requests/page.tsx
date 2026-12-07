import type { Metadata } from "next";
import { approveTimeRequest, declineTimeRequest } from "@/app/actions/time-requests";
import { AdminPage } from "@/components/admin-ui";
import { ActionForm, EditPanel, Field, SubmitButton } from "@/components/form";
import { StatusBadge } from "@/components/ui";
import { studentWhatsApp } from "@/lib/calendar-core";
import { adminDb, must } from "@/lib/data/admin";
import { formatDateTime, formatPrice } from "@/lib/format";

export const metadata: Metadata = { title: "Time requests" };

type Row = {
  id: string; status: string; starts_at: string; student_note: string; admin_reply: string; created_at: string; decided_at: string | null;
  student: { full_name: string; email: string; phone: string } | null;
  service: { title: string; duration_minutes: number; price_paise: number };
};
const SELECT = "id, status, starts_at, student_note, admin_reply, created_at, decided_at, student:profiles(full_name, email, phone), service:counselling_services(title, duration_minutes, price_paise)";

export default async function Requests() {
  const db = await adminDb();
  const [waiting, answered] = await Promise.all([
    db.from("time_requests").select(SELECT).eq("status", "pending").order("starts_at", { ascending: true }),
    db.from("time_requests").select(SELECT).in("status", ["approved", "declined"]).order("decided_at", { ascending: false }).limit(15),
  ]);
  const pending = must(waiting) as unknown as Row[];
  const recent = must(answered) as unknown as Row[];

  return (
    <AdminPage
      title="Time requests"
      intro="Students ask for a time that isn’t listed. Nothing is booked until you approve it. Approving opens that time, holds it for the student for 48 hours and emails them to pay; declining tells them it isn’t possible."
    >
      {pending.length === 0 && <p className="panel px-4 py-6 text-sm text-muted">No requests are waiting.</p>}
      <ul className="space-y-3">
        {pending.map((r) => {
          const chat = r.student && studentWhatsApp(r.student.phone, `Hello ${r.student.full_name || ""}, this is Premalatha from KITES. About your request for ${formatDateTime(r.starts_at)}: `);
          return (
            <li key={r.id} className="panel p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold">{formatDateTime(r.starts_at)}</h2>
                  <p className="text-sm">{r.service.title} · {r.service.duration_minutes} minutes · {formatPrice(r.service.price_paise)}</p>
                  <p className="mt-1 text-sm text-muted">
                    {r.student?.full_name || "A student"}{r.student?.email && ` · ${r.student.email}`}{r.student?.phone && ` · ${r.student.phone}`}
                  </p>
                  <p className="mt-1 text-xs text-muted">Asked {formatDateTime(r.created_at)}</p>
                </div>
                <StatusBadge status="awaiting" />
              </div>
              {r.student_note && <p className="mt-3 whitespace-pre-wrap break-words rounded-sm border-l-4 border-gold bg-sand p-3 text-sm"><span className="font-bold text-brand">Student wrote: </span>{r.student_note}</p>}
              {chat && <a href={chat} target="_blank" rel="noopener noreferrer" className="text-link mt-3 inline-block text-sm">Message on WhatsApp</a>}
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <ActionForm action={approveTimeRequest} className="space-y-3 rounded-sm border border-line bg-paper p-4">
                  <input type="hidden" name="id" value={r.id} />
                  <Field name="reply" label="Message to the student (optional)" as="textarea" maxLength={500} placeholder="e.g. Please keep your marks sheet ready." />
                  <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Approving…">Approve this time</SubmitButton>
                </ActionForm>
                <EditPanel label="Decline…" className="self-start rounded-sm border border-line bg-paper p-4">
                  <ActionForm action={declineTimeRequest} confirm="Decline this request and tell the student?" className="mt-3 space-y-3">
                    <input type="hidden" name="id" value={r.id} />
                    <Field name="reply" label="Why, and what they could do (optional)" as="textarea" maxLength={500} placeholder="e.g. I’m not available that day. Tuesday or Wednesday would work." />
                    <SubmitButton className="btn btn-danger btn-sm" pendingLabel="Declining…">Decline</SubmitButton>
                  </ActionForm>
                </EditPanel>
              </div>
            </li>
          );
        })}
      </ul>

      {recent.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-lg font-extrabold text-brand">Recently answered</h2>
          <ul className="panel mt-3">
            {recent.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 text-sm last:border-b-0">
                <span><strong>{r.student?.full_name || r.student?.email || "Student"}</strong> · {formatDateTime(r.starts_at)}{r.admin_reply && <span className="text-muted"> · “{r.admin_reply}”</span>}</span>
                <StatusBadge status={r.status} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </AdminPage>
  );
}
