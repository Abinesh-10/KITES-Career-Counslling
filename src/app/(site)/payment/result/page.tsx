import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/auto-refresh";
import { StatusKite } from "@/components/status-kite";
import { StatusBadge } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { formatPrice } from "@/lib/format";
import { upiReference } from "@/lib/upi";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Payment status", robots: { index: false } };

const COPY: Record<string, { title: string; text: string }> = {
  paid: { title: "Payment successful", text: "Your payment has been verified." },
  pending: { title: "Payment pending", text: "Your bank hasn’t confirmed this payment yet. This page will update; please don’t pay again for now." },
  created: { title: "Waiting for confirmation", text: "We haven’t received a confirmed payment for this order. If money has left your account, don’t pay again. Check your payments page shortly." },
  failed: { title: "Payment failed", text: "The payment didn’t go through and nothing was unlocked. If your account was debited, your bank normally reverses it. You can try again." },
  cancelled: { title: "Payment cancelled", text: "You closed the payment window. Nothing was unlocked." },
  needs_refund: { title: "Payment received, but we couldn’t complete your order", text: "The item was no longer available (for example, the last seat was taken or you already own it). A refund is due. Contact KITES with the reference below." },
  refunded: { title: "Payment refunded", text: "This payment has been refunded." },
};

// paying straight to the counsellor's UPI ID: nothing is unlocked until an admin checks the money
const UPI_COPY = {
  checking: { title: "Waiting for KITES to check your payment", text: "We’ve received your UPI details. KITES checks every payment against its bank record, which can take a few hours. You’ll see the result here and on your dashboard. Please don’t pay again." },
  rejected: { title: "We couldn’t match your payment", text: "KITES couldn’t find this payment, so nothing has been unlocked. If you did pay, check the reference number and send your details again." },
  paid: { title: "Payment approved", text: "KITES has checked your payment and unlocked your order." },
  unsent: { title: "Payment details not sent yet", text: "If you have paid, open the item again and send your reference number and screenshot. If not, nothing has been charged." },
};

export default async function PaymentResultPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const order = (await searchParams).order ?? "";
  const viewer = await requireUser(`/payment/result?order=${encodeURIComponent(order)}`);
  const supabase = await createClient();
  const { data: payment, error } = await supabase
    .from("payments")
    .select("id, kind, status, method, amount_paise, description, razorpay_order_id, razorpay_payment_id, video:videos(slug)")
    .eq("razorpay_order_id", order)
    .eq("user_id", viewer.id)
    .maybeSingle();
  if (error) throw new Error("Could not load the payment.");
  if (!payment) notFound();

  const manual = payment.method === "upi_manual";
  // the latest UPI claim decides what a manual payment says
  const claim = manual
    ? (await supabase.from("upi_claims").select("status, reject_reason")
        .eq("payment_id", payment.id).order("created_at", { ascending: false }).limit(1).maybeSingle()).data
    : null;
  const rejected = manual && payment.status === "created" && claim?.status === "rejected";
  const copy = !manual ? COPY[payment.status] ?? COPY.created
    : payment.status === "pending" ? UPI_COPY.checking
    : rejected ? { title: UPI_COPY.rejected.title, text: `${UPI_COPY.rejected.text}${claim?.reject_reason ? ` Reason: ${claim.reject_reason}` : ""}` }
    : payment.status === "paid" ? UPI_COPY.paid
    : payment.status === "created" ? UPI_COPY.unsent
    : COPY[payment.status] ?? COPY.created;
  const video = payment.video as unknown as { slug: string } | null;
  const waiting = payment.status === "pending" || (payment.status === "created" && !manual);
  const itemHref = payment.kind === "video" && video ? `/videos/${video.slug}` : "/counselling";

  return (
    <div className="container-page max-w-2xl py-14">
      {waiting && <AutoRefresh />}
      {payment.status === "paid" && <StatusKite mode="landed" />}
      {waiting && <StatusKite mode="waiting" />}
      <StatusBadge status={payment.status} />
      <h1 className="mt-4 text-3xl font-extrabold" aria-live="polite">{copy.title}</h1>
      <p className="mt-4 leading-7 text-muted">{copy.text}</p>

      <dl className="panel mt-8 divide-y divide-line text-sm">
        {[
          ["Item", payment.description],
          ["Amount", formatPrice(payment.amount_paise)],
          ["Order reference", manual ? upiReference(payment.razorpay_order_id) : payment.razorpay_order_id],
          [manual ? "UPI reference (UTR)" : "Payment reference", manual ? payment.razorpay_payment_id?.replace(/^upi_/, "") : payment.razorpay_payment_id],
        ].filter(([, value]) => value).map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 px-4 py-3">
            <dt className="text-muted">{label}</dt>
            <dd className="break-all text-right font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        {payment.status === "paid" && payment.kind === "video" && video && (
          <Link href={`/videos/${video.slug}/watch`} className="btn btn-accent">Watch now</Link>
        )}
        {payment.status === "paid" && payment.kind === "counselling" && (
          <Link href="/dashboard/bookings" className="btn btn-accent">View my booking</Link>
        )}
        {(payment.status === "failed" || payment.status === "cancelled" || rejected) && (
          <Link href={itemHref} className="btn btn-primary">{rejected ? "Send details again" : "Try again"}</Link>
        )}
        <Link href="/dashboard/purchases" className="btn btn-outline">My payments</Link>
      </div>
    </div>
  );
}
