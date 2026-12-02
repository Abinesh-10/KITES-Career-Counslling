import { after, NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, studentRoute } from "@/lib/api";
import { isRazorpayConfigured, serverEnv } from "@/lib/env.server";
import { syncPaymentSlot } from "@/lib/google-calendar";
import { notifyBookingConfirmed } from "@/lib/notify";
import { capturePayment, fetchPayment } from "@/lib/razorpay";
import { verifyCheckoutSignature } from "@/lib/signatures";
import { createAdminClient } from "@/lib/supabase/admin";

const id = z.string().regex(/^[A-Za-z0-9_]{6,64}$/);
const schema = z.object({ orderId: id, paymentId: id, signature: z.string().min(32).max(128) });

export const POST = studentRoute(schema, async ({ orderId, paymentId, signature }, viewer) => {
  if (!isRazorpayConfigured()) return jsonError(503, "Online payment isn’t set up yet.", "not_configured");
  if (!verifyCheckoutSignature(orderId, paymentId, signature, serverEnv.razorpay.keySecret)) {
    return jsonError(400, "The payment couldn’t be verified. Nothing has been unlocked.", "bad_signature");
  }

  const db = createAdminClient();
  const { data: record, error } = await db
    .from("payments")
    .select("amount_paise")
    .eq("razorpay_order_id", orderId)
    .eq("user_id", viewer.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!record) return jsonError(404, "We couldn’t find that order.");

  // a signature proves authenticity; the gateway tells us whether money was taken
  let payment = await fetchPayment(paymentId);
  if (payment.order_id !== orderId || payment.amount !== record.amount_paise || payment.currency !== "INR") {
    return jsonError(400, "The payment details don’t match this order.", "mismatch");
  }
  if (payment.status === "authorized") {
    // the webhook may capture it first, so a failed capture is not fatal
    payment = await capturePayment(paymentId, record.amount_paise).catch(() => fetchPayment(paymentId));
  }

  if (payment.status !== "captured") {
    await db.rpc("mark_payment_unsuccessful", {
      p_order_id: orderId,
      p_status: payment.status === "failed" ? "failed" : "pending",
      p_reason: `Gateway status: ${payment.status}`,
    });
  } else {
    const fulfilled = await db.rpc("fulfill_payment", {
      p_order_id: orderId, p_payment_id: paymentId, p_amount_paise: payment.amount,
    });
    if (fulfilled.error) throw new Error(fulfilled.error.message);
    after(() => syncPaymentSlot("razorpay_order_id", orderId));
    after(() => notifyBookingConfirmed("razorpay_order_id", orderId));
  }
  return NextResponse.json({ ok: true });
});
