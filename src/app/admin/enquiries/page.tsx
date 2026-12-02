import type { Metadata } from "next";
import Link from "next/link";
import { deleteEnquiry, updateEnquiry } from "@/app/actions/admin-content";
import { AdminPage, Pager, pageNumber } from "@/components/admin-ui";
import { ActionForm, EditPanel, Field, SubmitButton } from "@/components/form";
import { StatusBadge } from "@/components/ui";
import { adminDb, must } from "@/lib/data/admin";
import { studentWhatsApp } from "@/lib/calendar-core";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Enquiries" };
const SIZE = 20;
const FILTERS = [["", "All"], ["new", "New"], ["contacted", "Contacted"], ["closed", "Closed"]];

export default async function Enquiries({ searchParams }: { searchParams: Promise<{ page?: string; status?: string }> }) {
  const params = await searchParams;
  const page = pageNumber(params.page);
  const status = FILTERS.some(([v]) => v === params.status) ? params.status! : "";
  const db = await adminDb();
  let query = db.from("enquiries").select("*", { count: "exact" })
    .order("created_at", { ascending: false }).range((page - 1) * SIZE, page * SIZE - 1);
  if (status) query = query.eq("status", status);
  const result = await query;
  const enquiries = must(result);

  return (
    <AdminPage title="Counselling enquiries" intro="These contain personal details of families and students. Use them only to respond, and delete them when they are no longer needed.">
      <nav aria-label="Filter by status" className="mb-5 flex flex-wrap gap-2">
        {FILTERS.map(([value, label]) => (
          <Link key={label} href={value ? `/admin/enquiries?status=${value}` : "/admin/enquiries"} aria-current={status === value ? "page" : undefined}
            className="btn btn-outline btn-sm aria-[current=page]:border-brand aria-[current=page]:bg-brand aria-[current=page]:text-white">
            {label}
          </Link>
        ))}
      </nav>
      {enquiries.length === 0 && <p className="panel px-4 py-6 text-sm text-muted">No enquiries here.</p>}
      <ul className="space-y-3">
        {enquiries.map((e) => (
          <li key={e.id} className="panel p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-bold">{e.parent_name} <span className="font-normal text-muted">for</span> {e.student_name}</h2>
                <p className="text-sm">{e.guidance_area} · {e.education_level}{e.stream && ` · ${e.stream}`}</p>
                <p className="mt-1 text-xs text-muted">{formatDateTime(e.created_at)} · reference {e.reference}</p>
              </div>
              <StatusBadge status={e.status} />
            </div>
            <p className="mt-3 text-sm">
              Prefers <strong>{e.contact_method === "whatsapp" ? "WhatsApp" : "a phone call"}</strong>:{" "}
              {e.contact_method === "whatsapp"
                ? <a className="text-link" href={`https://wa.me/${e.phone}`} target="_blank" rel="noopener noreferrer">+{e.phone}</a>
                : <a className="text-link" href={`tel:+${e.phone}`}>+{e.phone}</a>}
            </p>
            {(() => {
              const reply = studentWhatsApp(e.phone, `Hello ${e.parent_name}, this is Premalatha from KITES Career Counselling. Thank you for your enquiry about ${e.student_name} (reference ${e.reference}). When would be a good time to talk?`);
              return reply && (
                <a href={reply} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-sm mt-3">
                  Reply on WhatsApp with a ready message
                </a>
              );
            })()}
            {e.admin_note && <p className="mt-3 whitespace-pre-wrap break-words rounded-sm border-l-4 border-gold bg-sand p-3 text-sm"><span className="font-bold text-brand">Notes: </span>{e.admin_note}</p>}
            <EditPanel className="mt-3" label={e.admin_note ? "Edit notes or status" : "Add notes or change status"}>
              <div className="mt-3 max-w-xl space-y-4">
                <ActionForm action={updateEnquiry} className="space-y-3">
                  <input type="hidden" name="id" value={e.id} />
                  <Field name="status" label="Status" as="select" defaultValue={e.status}>
                    <option value="new">New</option>
                    <option value="contacted">Contacted</option>
                    <option value="closed">Closed</option>
                  </Field>
                  <Field name="note" label="Notes (private to admins)" as="textarea" maxLength={2000} defaultValue={e.admin_note} />
                  <SubmitButton className="btn btn-outline btn-sm">Save</SubmitButton>
                </ActionForm>
                <ActionForm action={deleteEnquiry} confirm="Permanently delete this enquiry? This cannot be undone." className="space-y-2">
                  <input type="hidden" name="id" value={e.id} />
                  <SubmitButton className="btn btn-danger btn-sm">Delete enquiry</SubmitButton>
                </ActionForm>
              </div>
            </EditPanel>
          </li>
        ))}
      </ul>
      <Pager page={page} total={result.count ?? 0} pageSize={SIZE} href={(p) => `/admin/enquiries?page=${p}&status=${status}`} />
    </AdminPage>
  );
}
