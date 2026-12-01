import type { Metadata } from "next";
import { EmptyState, Notice, PageHeader, StatusBadge } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getPayments } from "@/lib/data/student";
import { formatDateTime, formatPrice } from "@/lib/format";

export const metadata: Metadata = { title: "My payments" };

export default async function PaymentsPage() {
  const viewer = await requireUser("/dashboard/purchases");
  const payments = await getPayments(viewer.id);

  return (
    <>
      <PageHeader title="Payments" intro="Every payment attempt on your account, with the Razorpay references you can quote if you need help." />
      <div className="container-page space-y-6 py-10">
        {payments.some((p) => p.status === "needs_refund") && (
          <Notice tone="warn">
            A payment marked “Refund due” was received but couldn’t be applied. Contact KITES with its payment reference.
          </Notice>
        )}
        {payments.length === 0 ? (
          <EmptyState title="No payments yet">Your receipts and payment references will appear here.</EmptyState>
        ) : (
          <div className="panel overflow-x-auto">
            <table className="data-table">
              <thead><tr><th>Item</th><th>Date</th><th>Amount</th><th>Status</th><th>References</th></tr></thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td data-label="Item" className="font-semibold">{p.description}</td>
                    <td data-label="Date">{formatDateTime(p.paidAt ?? p.createdAt)}</td>
                    <td data-label="Amount">{formatPrice(p.amountPaise)}</td>
                    <td data-label="Status"><StatusBadge status={p.status} /></td>
                    <td data-label="References" className="break-all font-mono text-xs text-muted">
                      <span>Order {p.orderId}{p.paymentId && <><br />Payment {p.paymentId}</>}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
