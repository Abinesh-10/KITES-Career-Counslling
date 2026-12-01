/** Maps a verified Razorpay webhook event to the database function to run. */
type Entity = {
  id?: string; order_id?: string; amount?: number; amount_refunded?: number; error_description?: string | null;
};

export type WebhookEvent = { event?: string; payload?: { payment?: { entity?: Entity } } };

export type WebhookAction =
  | { fn: "fulfill_payment"; args: { p_order_id: string; p_payment_id: string; p_amount_paise: number } }
  | { fn: "mark_payment_unsuccessful"; args: { p_order_id: string; p_status: "failed" | "pending"; p_reason: string } }
  | { fn: "mark_payment_refunded"; args: { p_payment_id: string } }
  | null;

export function webhookAction({ event, payload }: WebhookEvent): WebhookAction {
  const payment = payload?.payment?.entity;
  if (!payment?.id) return null;

  if (event === "refund.processed") {
    // partial refunds keep access; only a full refund withdraws it
    const full = payment.amount !== undefined && (payment.amount_refunded ?? 0) >= payment.amount;
    return full ? { fn: "mark_payment_refunded", args: { p_payment_id: payment.id } } : null;
  }
  if (!payment.order_id) return null;

  switch (event) {
    case "payment.captured":
    case "order.paid":
      if (typeof payment.amount !== "number") return null;
      return {
        fn: "fulfill_payment",
        args: { p_order_id: payment.order_id, p_payment_id: payment.id, p_amount_paise: payment.amount },
      };
    case "payment.authorized":
      return { fn: "mark_payment_unsuccessful", args: { p_order_id: payment.order_id, p_status: "pending", p_reason: "Authorised, awaiting capture" } };
    case "payment.failed":
      return { fn: "mark_payment_unsuccessful", args: { p_order_id: payment.order_id, p_status: "failed", p_reason: payment.error_description ?? "Payment failed" } };
    default:
      return null;
  }
}
