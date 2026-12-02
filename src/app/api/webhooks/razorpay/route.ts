import { after, NextResponse } from "next/server";
import { isAdminDbConfigured, serverEnv } from "@/lib/env.server";
import { syncPaymentSlot } from "@/lib/google-calendar";
import { notifyBookingConfirmed } from "@/lib/notify";
import { webhookAction, type WebhookEvent } from "@/lib/razorpay-webhook";
import { verifyWebhookSignature } from "@/lib/signatures";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const { webhookSecret } = serverEnv.razorpay;
  if (!webhookSecret || !isAdminDbConfigured()) {
    return NextResponse.json({ error: "Webhook is not configured." }, { status: 503 });
  }
  // the signature covers the exact bytes received, so read before parsing
  const raw = await request.text();
  if (!verifyWebhookSignature(raw, request.headers.get("x-razorpay-signature") ?? "", webhookSecret)) {
    return NextResponse.json({ error: "Invalid signature." }, { status: 400 });
  }

  let event: WebhookEvent;
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid body." }, { status: 400 });
  }

  const action = webhookAction(event);
  if (!action) return NextResponse.json({ received: true, ignored: true });

  // every database function is idempotent, so redelivery is harmless
  const { data, error } = await createAdminClient().rpc(action.fn, action.args);
  if (error) {
    console.error("Webhook processing failed", event.event, error.message);
    return NextResponse.json({ error: "Processing failed." }, { status: 500 }); // Razorpay will retry
  }
  if (data?.result === "amount_mismatch" || data?.result === "needs_refund") {
    console.warn("Payment needs attention", data.result, event.event);
  }
  if (action.fn === "fulfill_payment") {
    after(() => syncPaymentSlot("razorpay_order_id", action.args.p_order_id));
    after(() => notifyBookingConfirmed("razorpay_order_id", action.args.p_order_id));
  } else if (action.fn === "mark_payment_refunded") {
    after(() => syncPaymentSlot("razorpay_payment_id", action.args.p_payment_id));
  }
  return NextResponse.json({ received: true });
}
