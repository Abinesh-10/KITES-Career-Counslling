"use client";

import { CheckoutButton } from "@/components/checkout-button";
import { UpiPay } from "@/components/upi-pay";
import { formatPrice } from "@/lib/format";

/** Pays for a time the counsellor approved. It is the same payment as for a listed time. */
export function ApprovedPayment({ slotId, pricePaise, paymentsReady, upiReady }: {
  slotId: string; pricePaise: number; paymentsReady: boolean; upiReady: boolean;
}) {
  const payload = { slotId, note: "" };
  if (!paymentsReady && !upiReady) return <p className="text-sm font-medium text-warn">Online payment isn’t available yet. Please contact KITES.</p>;
  return (
    <div className="max-w-sm space-y-3">
      {paymentsReady ? (
        <>
          <CheckoutButton endpoint="/api/checkout/counselling" payload={payload} className="btn btn-accent w-full">
            Pay and confirm · {formatPrice(pricePaise)}
          </CheckoutButton>
          {upiReady && <UpiPay endpoint="/api/checkout/counselling" payload={payload} />}
        </>
      ) : (
        <UpiPay endpoint="/api/checkout/counselling" payload={payload} primary>
          Pay and confirm by UPI · {formatPrice(pricePaise)}
        </UpiPay>
      )}
    </div>
  );
}
