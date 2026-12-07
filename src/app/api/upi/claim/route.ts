import { randomUUID } from "node:crypto";
import { after, NextResponse } from "next/server";
import { z } from "zod";
import { isSameOrigin, jsonError } from "@/lib/api";
import { getViewer } from "@/lib/auth";
import { isAdminDbConfigured } from "@/lib/env.server";
import { notifyUpiClaim } from "@/lib/notify";
import { createAdminClient } from "@/lib/supabase/admin";
import { cleanUtr, isUtr, PROOF_MAX_BYTES, sniffImage } from "@/lib/upi";

const REFUSALS: Record<string, [number, string]> = {
  not_found: [404, "We couldn’t find that payment."],
  not_open: [409, "This payment has already been dealt with."],
  already_pending: [409, "You’ve already sent the details for this payment. We’re checking it."],
  too_many: [429, "You have several payments waiting to be checked. Please wait until they are confirmed."],
  utr_used: [409, "That reference number has already been used for another payment. Check it and try again."],
};

/** The student's UTR and screenshot for a payment made straight to the counsellor's UPI ID. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "Request blocked.");
  try {
    const viewer = await getViewer();
    if (!viewer) return jsonError(401, "Please log in again.", "signed_out");
    if (!isAdminDbConfigured()) return jsonError(503, "Payment isn’t set up yet. Please try again later.", "not_configured");

    const form = await request.formData().catch(() => null);
    if (!form) return jsonError(400, "The request was not valid.");
    const paymentId = z.uuid().safeParse(form.get("paymentId"));
    const utr = cleanUtr(String(form.get("utr") ?? ""));
    const proof = form.get("proof");
    if (!paymentId.success) return jsonError(400, "The request was not valid.");
    if (!isUtr(utr)) return jsonError(400, "Enter the 12-digit UTR (reference number) from your UPI app.", "bad_utr");
    if (!(proof instanceof File) || proof.size === 0) return jsonError(400, "Attach a screenshot of the payment.", "no_proof");
    if (proof.size > PROOF_MAX_BYTES) return jsonError(413, "That screenshot is too large. Use one under 4 MB.", "too_big");

    const bytes = new Uint8Array(await proof.arrayBuffer());
    const image = sniffImage(bytes);
    if (!image) return jsonError(400, "The screenshot must be a JPG, PNG or WebP image.", "bad_image");

    const db = createAdminClient();
    const path = `${viewer.id}/${randomUUID()}.${image.ext}`;
    const upload = await db.storage.from("payment-proofs").upload(path, bytes, { contentType: image.type, upsert: false });
    if (upload.error) throw new Error(upload.error.message);

    const { data, error } = await db.rpc("submit_upi_claim", {
      p_user_id: viewer.id, p_payment_id: paymentId.data, p_utr: utr, p_proof_path: path,
    });
    if (error || data?.result !== "submitted") {
      await db.storage.from("payment-proofs").remove([path]);
      if (error) throw new Error(error.message);
      const [status, message] = REFUSALS[data?.result] ?? [409, "These details couldn’t be sent."];
      return jsonError(status, message, data?.result);
    }

    const payment = await db.from("payments").select("description, amount_paise, razorpay_order_id").eq("id", paymentId.data).single();
    after(() => notifyUpiClaim({
      student: viewer.fullName || viewer.email, item: payment.data?.description ?? "an order",
      amountPaise: payment.data?.amount_paise ?? 0, utr,
    }));
    return NextResponse.json({ ok: true, orderId: payment.data?.razorpay_order_id });
  } catch (error) {
    console.error("UPI claim failed", error instanceof Error ? error.message : error);
    return jsonError(500, "Something went wrong on our side. Please try again.");
  }
}
