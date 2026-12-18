import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, studentRoute } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";

const schema = z.object({
  orderId: z.string().regex(/^[A-Za-z0-9_]{6,64}$/),
  outcome: z.enum(["cancelled", "failed"]),
});

/**
 * Records an abandoned or declined attempt. It can only ever withhold access,
 * and a later verified payment still overrides it.
 */
export const POST = studentRoute(schema, async ({ orderId, outcome }, viewer) => {
  const db = createAdminClient();
  const { data } = await db
    .from("payments").select("id, method").eq("razorpay_order_id", orderId).eq("user_id", viewer.id).maybeSingle();
  if (!data) return jsonError(404, "We couldn’t find that order.");
  // a UPI payment is settled by the counsellor checking the money, so closing a page must not mark it failed
  if (data.method === "upi_manual") return NextResponse.json({ ok: true });
  const { error } = await db.rpc("mark_payment_unsuccessful", {
    p_order_id: orderId,
    p_status: outcome,
    p_reason: outcome === "cancelled" ? "Checkout closed by the student" : "Declined during checkout",
  });
  if (error) throw new Error(error.message);
  return NextResponse.json({ ok: true });
});
