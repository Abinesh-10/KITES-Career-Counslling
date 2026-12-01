import "server-only";
import { createOrder } from "@/lib/razorpay";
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
