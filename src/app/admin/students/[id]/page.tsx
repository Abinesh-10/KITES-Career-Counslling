import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { managePurchase } from "@/app/actions/admin";
import { AdminPage, Table } from "@/components/admin-ui";
import { ActionForm, SubmitButton } from "@/components/form";
import { Notes } from "@/components/notes";
import { StatusBadge, ViewAllowance } from "@/components/ui";
import { adminDb, must } from "@/lib/data/admin";
import { uuidField } from "@/lib/forms";
import { formatDate, formatDateTime, formatPrice } from "@/lib/format";

export const metadata: Metadata = { title: "Student" };

function Action({ purchaseId, intent, label, confirm, danger }: { purchaseId: string; intent: string; label: string; confirm: string; danger?: boolean }) {
  return (
    <ActionForm action={managePurchase} confirm={confirm} className="flex flex-col items-start gap-2">
      <input type="hidden" name="purchaseId" value={purchaseId} />
      <input type="hidden" name="intent" value={intent} />
      <SubmitButton className={`btn btn-sm ${danger ? "btn-danger" : "btn-outline"}`}>{label}</SubmitButton>
    </ActionForm>
  );
}

export default async function Student({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidField.safeParse(id).success) notFound();
  const db = await adminDb();
  const [profile, purchases, payments, noteRows] = await Promise.all([
    db.from("profiles").select("*").eq("id", id).maybeSingle(),
    db.from("purchases")
      .select("id, status, views_allowed, views_used, repurchase_enabled, created_at, video:videos(title), sessions:viewing_sessions(status, covered_seconds, duration_seconds, start_count)")
      .eq("user_id", id).order("created_at", { ascending: false }),
    db.from("payments").select("id, description, amount_paise, status, created_at, razorpay_payment_id").eq("user_id", id).order("created_at", { ascending: false }).limit(100),
    db.from("counsellor_notes")
      .select("id, body, booking_id, created_at, updated_at, booking:counselling_bookings(slot:counselling_slots(starts_at))")
      .eq("student_id", id).order("created_at", { ascending: false }).limit(500),
  ]);
  if (profile.error) throw new Error("Could not load the student.");
  if (!profile.data) notFound();
  const owned = must(purchases);
  const history = must(payments);
  const notes = must(noteRows).map((n) => {
    const booking = n.booking as unknown as { slot: { starts_at: string } } | null;
    return { ...n, session: booking ? formatDateTime(booking.slot.starts_at) : undefined };
  });

  return (
    <AdminPage
      title={profile.data.full_name || profile.data.email}
      intro={[profile.data.email, profile.data.phone, `Registered ${formatDate(profile.data.created_at)}`].filter(Boolean).join(" · ")}
      actions={<Link href="/admin/students" className="btn btn-outline btn-sm">All students</Link>}
    >
      {profile.data.age_group === "minor" && (
        <section aria-labelledby="parent-heading" className="panel mb-6 max-w-3xl p-5 text-sm">
          <h2 id="parent-heading" className="font-bold">Under 18: parent or guardian</h2>
          <p className="mt-1">{profile.data.parent_name} · <a className="text-link" href={`tel:${profile.data.parent_phone.replace(/[^\d+]/g, "")}`}>{profile.data.parent_phone}</a></p>
          <p className="mt-1 text-muted">
            {profile.data.parent_consent_at ? `Consent ticked at sign-up on ${formatDate(profile.data.parent_consent_at)}. This was not verified.` : "No consent was recorded."}
          </p>
        </section>
      )}
      <section aria-label="Counsellor notes" className="mb-10 max-w-3xl">
        <Notes notes={notes} studentId={id} label="Add a note about this student" />
      </section>

      <h2 className="mb-3 text-lg font-bold">Purchased videos and viewing allowance</h2>
      {owned.length === 0 ? (
        <p className="panel px-4 py-6 text-sm text-muted">This student hasn’t purchased a video.</p>
      ) : (
        <ul className="panel divide-y divide-line">
          {owned.map((p) => {
            const open = p.sessions.find((s) => s.status === "active");
            return (
              <li key={p.id} className="space-y-3 p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-bold">{(p.video as unknown as { title: string }).title}</h3>
                    <p className="text-xs text-muted">Bought {formatDate(p.created_at)}{p.repurchase_enabled && " · repurchase enabled"}</p>
                  </div>
                  <StatusBadge status={p.status} />
                </div>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
                  <ViewAllowance remaining={p.views_allowed - p.views_used} total={p.views_allowed} />
                  <span className="text-muted">{p.views_used} completed</span>
                  {open && (
                    <span className="text-muted">
                      Unfinished viewing: {Math.round((open.covered_seconds / open.duration_seconds) * 100)}% watched, opened {open.start_count} times
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-start gap-2">
                  {p.status === "active" ? (
                    <>
                      <Action purchaseId={p.id} intent="add_view" label="Grant one extra viewing" confirm="Grant one extra viewing for this video?" />
                      {open && <Action purchaseId={p.id} intent="reset_reopens" label="Reset reopening limit" confirm="Reset the reopening count for the unfinished viewing?" />}
                      <Action
                        purchaseId={p.id}
                        intent={p.repurchase_enabled ? "block_repurchase" : "allow_repurchase"}
                        label={p.repurchase_enabled ? "Disable repurchase" : "Allow buying again"}
                        confirm="Change whether this student can buy this video again?"
                      />
                      <Action purchaseId={p.id} intent="revoke" label="Revoke access" danger confirm="Revoke access? This does not refund the payment." />
                    </>
                  ) : (
                    <Action purchaseId={p.id} intent="restore" label="Restore access" confirm="Restore access to this video?" />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <h2 className="mb-3 mt-10 text-lg font-bold">Payments</h2>
      <Table head={["Item", "Date", "Amount", "Status", "Payment ID"]} count={history.length} empty="No payment attempts.">
        {history.map((p) => (
          <tr key={p.id}>
            <td data-label="Item">{p.description}</td>
            <td data-label="Date">{formatDate(p.created_at)}</td>
            <td data-label="Amount">{formatPrice(p.amount_paise)}</td>
            <td data-label="Status"><StatusBadge status={p.status} /></td>
            <td data-label="Payment ID" className="break-all font-mono text-xs">{p.razorpay_payment_id ?? "—"}</td>
          </tr>
        ))}
      </Table>
    </AdminPage>
  );
}
