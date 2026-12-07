import type { Metadata } from "next";
import Link from "next/link";
import { reviewUpiClaim } from "@/app/actions/admin-upi";
import { AdminPage } from "@/components/admin-ui";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { StatusBadge } from "@/components/ui";
import { adminDb, must } from "@/lib/data/admin";
import { formatDateTime, formatPrice } from "@/lib/format";
import { upiReference } from "@/lib/upi";

export const metadata: Metadata = { title: "UPI payments" };

type Claim = {
  id: string; utr: string; proof_path: string | null; status: "pending" | "approved" | "rejected";
  reject_reason: string; outcome: string | null; created_at: string; reviewed_at: string | null;
  payment: { description: string; amount_paise: number; kind: string; razorpay_order_id: string };
  student: { id: string; full_name: string; email: string; phone: string };
};

const SELECT = "id, utr, proof_path, status, reject_reason, outcome, created_at, reviewed_at, payment:payments(description, amount_paise, kind, razorpay_order_id), student:profiles!user_id(id, full_name, email, phone)";

export default async function AdminUpi() {
  const db = await adminDb();
  const [waiting, recent, settings] = await Promise.all([
    db.from("upi_claims").select(SELECT).eq("status", "pending").order("created_at", { ascending: true }),
    db.from("upi_claims").select(SELECT).neq("status", "pending").order("reviewed_at", { ascending: false }).limit(15),
    db.from("app_settings").select("upi_id").single(),
  ]);
  const pending = must(waiting) as unknown as Claim[];
  const reviewed = must(recent) as unknown as Claim[];
  const upiId = String(must(settings).upi_id ?? "");

  // screenshots are private: each is shown through a link that expires in ten minutes
  const paths = pending.map((c) => c.proof_path).filter((p): p is string => Boolean(p));
  const signed = paths.length ? await db.storage.from("payment-proofs").createSignedUrls(paths, 600) : { data: [] };
  const proofUrl = new Map((signed.data ?? []).map((s) => [s.path, s.signedUrl]));
  const proofLink = (claim: Claim) => (claim.proof_path ? proofUrl.get(claim.proof_path) ?? undefined : undefined);

  return (
    <AdminPage
      title="UPI payments"
      intro="Students who paid straight to your UPI ID wait here. Open your bank or UPI app, find a payment with the same UTR and amount, then approve it. Nothing is unlocked until you do."
    >
      {!upiId && (
        <p className="panel mb-6 px-4 py-4 text-sm">
          UPI payments are off. Add your UPI ID in <Link href="/admin/settings" className="text-link">Settings</Link> to turn them on.
        </p>
      )}

      <h2 className="mb-3 text-lg font-bold">Waiting to be checked ({pending.length})</h2>
      {pending.length === 0 && <p className="panel px-4 py-6 text-sm text-muted">Nothing is waiting.</p>}
      <ul className="space-y-4">
        {pending.map((claim) => (
          <li key={claim.id} className="panel p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-display text-2xl font-extrabold text-brand">{formatPrice(claim.payment.amount_paise)}</p>
                <p className="font-semibold">{claim.payment.description}</p>
                <p className="mt-1 text-sm text-muted">
                  <Link href={`/admin/students/${claim.student.id}`} className="text-link">{claim.student.full_name || claim.student.email}</Link>
                  {" · "}{claim.student.email}{claim.student.phone && ` · ${claim.student.phone}`}
                </p>
              </div>
              <dl className="text-sm sm:text-right">
                <div><dt className="inline text-muted">UTR </dt><dd className="inline font-bold tracking-wide">{claim.utr}</dd></div>
                <div><dt className="inline text-muted">Note </dt><dd className="inline font-semibold">{upiReference(claim.payment.razorpay_order_id)}</dd></div>
                <div className="text-muted">Sent {formatDateTime(claim.created_at)}</div>
              </dl>
            </div>

            {proofLink(claim) ? (
              <a href={proofLink(claim)} target="_blank" rel="noopener noreferrer" className="mt-4 inline-block">
                {/* eslint-disable-next-line @next/next/no-img-element -- a private, short-lived link to the student's screenshot */}
                <img src={proofLink(claim)} alt={`Payment screenshot from ${claim.student.full_name || claim.student.email}`} className="max-h-72 rounded-sm border border-line" />
                <span className="text-link mt-1 block text-sm">Open full size</span>
              </a>
            ) : (
              <p className="mt-4 text-sm text-muted">No screenshot is available.</p>
            )}
            <p className="mt-3 max-w-2xl text-xs leading-5 text-muted">
              A screenshot can be edited. Check the money in your own bank or UPI app: same UTR, same amount, received today or recently.
            </p>

            <div className="mt-4 grid gap-5 md:grid-cols-[auto_1fr] md:items-start">
              <ActionForm action={reviewUpiClaim} confirm={`Approve ${formatPrice(claim.payment.amount_paise)} from ${claim.student.full_name || claim.student.email}? This unlocks their order.`} className="space-y-3">
                <input type="hidden" name="claimId" value={claim.id} />
                <input type="hidden" name="intent" value="approve" />
                <SubmitButton className="btn btn-accent btn-sm" pendingLabel="Approving…">I received this money. Approve</SubmitButton>
              </ActionForm>
              <ActionForm action={reviewUpiClaim} className="space-y-3">
                <input type="hidden" name="claimId" value={claim.id} />
                <input type="hidden" name="intent" value="reject" />
                <Field name="reason" label="Reject: reason the student will see" maxLength={500} placeholder="For example: we could not find this UTR" />
                <SubmitButton className="btn btn-outline btn-sm" pendingLabel="Rejecting…">Reject</SubmitButton>
              </ActionForm>
            </div>
          </li>
        ))}
      </ul>

      {reviewed.length > 0 && (
        <>
          <h2 className="mb-3 mt-10 text-lg font-bold">Recently checked</h2>
          <ul className="panel divide-y divide-line text-sm">
            {reviewed.map((claim) => (
              <li key={claim.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
                <span>
                  <strong>{formatPrice(claim.payment.amount_paise)}</strong> · {claim.payment.description} ·{" "}
                  <Link href={`/admin/students/${claim.student.id}`} className="text-link">{claim.student.full_name || claim.student.email}</Link>
                  <span className="text-muted"> · UTR {claim.utr}</span>
                </span>
                <span className="flex items-center gap-2">
                  {claim.outcome === "needs_refund" && <strong className="text-danger">Refund due</strong>}
                  {claim.status === "rejected" && claim.reject_reason && <span className="text-muted">{claim.reject_reason}</span>}
                  <StatusBadge status={claim.status === "approved" ? "paid" : "failed"} />
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </AdminPage>
  );
}
