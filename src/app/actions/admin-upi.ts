"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { parseForm, uuidField, type ActionState } from "@/lib/forms";
import { syncPaymentSlot } from "@/lib/google-calendar";
import { notifyBookingConfirmed } from "@/lib/notify";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUpiId } from "@/lib/upi";

// Server Actions are public HTTP endpoints: every export starts with requireAdmin().

const done = (message: string): ActionState => {
  revalidatePath("/", "layout");
  return { ok: true, message };
};
const fail = (message: string, values?: Record<string, string>): ActionState => ({ ok: false, message, values });

const MESSAGES: Record<string, string> = {
  already_reviewed: "Someone has already dealt with this claim.",
  not_found: "That claim no longer exists.",
  unknown_order: "That payment no longer exists.",
};

export async function reviewUpiClaim(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const parsed = z.object({
    claimId: uuidField, intent: z.enum(["approve", "reject"]), reason: z.string().trim().max(500).default(""),
  }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail("Invalid request.");
  const { claimId, intent, reason } = parsed.data;
  if (intent === "reject" && !reason) return fail("Say why you are rejecting it. The student will see this.");

  const { data, error } = await createAdminClient().rpc("review_upi_claim", {
    p_claim_id: claimId, p_admin: admin.id, p_approve: intent === "approve", p_reason: reason,
  });
  if (error) return fail("The claim couldn’t be updated. Try again.");

  if (data.result === "fulfilled" || data.result === "needs_refund") {
    const orderId = data.order_id as string;
    after(() => syncPaymentSlot("razorpay_order_id", orderId));
    after(() => notifyBookingConfirmed("razorpay_order_id", orderId));
    return done(data.result === "fulfilled"
      ? "Approved. The student now has access."
      : "Approved, but the item is no longer available (the seat was taken or they already own it). Refund the student by UPI and let them know.");
  }
  if (data.result === "rejected") return done("Rejected. The student can send the right details again.");
  return fail(MESSAGES[data.result] ?? "The claim couldn’t be updated.");
}

export async function saveUpiSettings(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { data, values, failure } = parseForm(z.object({
    upiId: z.string().trim().max(100).refine((value) => value === "" || isUpiId(value), "Enter a UPI ID like name@bank, or leave it blank to turn this off."),
    payeeName: z.string().trim().max(100),
  }), form);
  if (failure) return failure;
  const { error } = await createAdminClient().from("app_settings")
    .update({ upi_id: data.upiId, upi_payee_name: data.payeeName }).eq("id", true);
  return error ? fail("The UPI details couldn’t be saved.", values) : { ...done(data.upiId ? "UPI payments are on." : "UPI payments are off."), values };
}
