import "server-only";
import { randomUUID } from "node:crypto";
import QRCode from "qrcode";
import type { UpiSettings } from "@/lib/data/upi";
import { createOrder } from "@/lib/razorpay";
import { upiLink, upiReference } from "@/lib/upi";
import { serverEnv } from "@/lib/env.server";
import type { Viewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

/** Everything the browser needs to open Razorpay Checkout. No secrets. */
export type CheckoutOrder = {
  keyId: string; orderId: string; amount: number; description: string;
  prefill: { name: string; email: string; contact: string };
};

type Target = { amountPaise: number; description: string } & (
  | { kind: "video"; videoId: string }
  | { kind: "counselling"; bookingId: string }
);

/** What the browser needs to show a manual UPI payment. */
export type UpiOrder = {
  paymentId: string; orderId: string; amount: number; description: string;
  upiId: string; payeeName: string; reference: string; link: string; qr: string;
  /** the student already sent their details and is waiting for the counsellor to check */
  claimPending: boolean;
};

/**
 * Records a payment to be made directly by UPI. No payment gateway is involved, so nothing is
 * unlocked until an admin approves the student's claim. An unfinished one for the same item and
 * price is reused, so repeated clicks don't pile up records.
 */
export async function openUpiOrder(viewer: Viewer, target: Target, upi: UpiSettings): Promise<UpiOrder> {
  const db = createAdminClient();
  const column = target.kind === "video" ? "video_id" : "booking_id";
  const targetId = target.kind === "video" ? target.videoId : target.bookingId;

  const { data: existing, error: lookupError } = await db
    .from("payments")
    .select("id, razorpay_order_id, status")
    .eq("user_id", viewer.id)
    .eq("method", "upi_manual")
    .eq(column, targetId)
    .eq("amount_paise", target.amountPaise)
    .in("status", ["created", "pending"])
    .gte("created_at", new Date(Date.now() - 24 * 3_600_000).toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lookupError) throw new Error(lookupError.message);

  let payment = existing;
  if (!payment) {
    const { data, error } = await db.from("payments").insert({
      user_id: viewer.id,
      kind: target.kind,
      [column]: targetId,
      description: target.description,
      amount_paise: target.amountPaise,
      method: "upi_manual",
      razorpay_order_id: `upi_${randomUUID().replaceAll("-", "")}`,
    }).select("id, razorpay_order_id, status").single();
    if (error) throw new Error(error.message);
    payment = data;
  }

  const reference = upiReference(payment.razorpay_order_id);
  const link = upiLink({ upiId: upi.upiId, payeeName: upi.payeeName, amountPaise: target.amountPaise, reference });
  const svg = await QRCode.toString(link, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  return {
    paymentId: payment.id,
    orderId: payment.razorpay_order_id,
    amount: target.amountPaise,
    description: target.description,
    upiId: upi.upiId,
    payeeName: upi.payeeName,
    reference,
    link,
    qr: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
    claimPending: payment.status === "pending",
  };
}

/**
 * Creates a Razorpay order and records it. A recent unfinished order for the
 * same item and price is reused, so repeated clicks don't pile up orders.
 */
export async function openOrder(viewer: Viewer, target: Target): Promise<CheckoutOrder> {
  const db = createAdminClient();
  const column = target.kind === "video" ? "video_id" : "booking_id";
  const targetId = target.kind === "video" ? target.videoId : target.bookingId;

  const { data: existing, error: lookupError } = await db
    .from("payments")
    .select("razorpay_order_id")
    .eq("user_id", viewer.id)
    .eq("method", "razorpay")
    .eq(column, targetId)
    .eq("amount_paise", target.amountPaise)
    .eq("status", "created")
    .gte("created_at", new Date(Date.now() - 30 * 60_000).toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lookupError) throw new Error(lookupError.message);

  let orderId = existing?.razorpay_order_id as string | undefined;
  if (!orderId) {
    const order = await createOrder(target.amountPaise, `rcpt_${Date.now()}`, { user_id: viewer.id, [column]: targetId });
    const { error } = await db.from("payments").insert({
      user_id: viewer.id,
      kind: target.kind,
      [column]: targetId,
      description: target.description,
      amount_paise: target.amountPaise,
      razorpay_order_id: order.id,
    });
    if (error) throw new Error(error.message);
    orderId = order.id;
  }

  return {
    keyId: serverEnv.razorpay.keyId,
    orderId,
    amount: target.amountPaise,
    description: target.description,
    prefill: { name: viewer.fullName, email: viewer.email, contact: viewer.phone },
  };
}
