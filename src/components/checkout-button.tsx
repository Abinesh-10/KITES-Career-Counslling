"use client";

import { LoaderCircle, Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { brand } from "@/lib/brand";

type RazorpaySuccess = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RazorpayInstance = { open: () => void; on: (event: string, handler: () => void) => void };
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

function loadCheckout() {
  return new Promise<void>((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(new Error("load"));
    };
    document.body.appendChild(script);
  });
}

const post = (url: string, body: unknown) =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

type Props = {
  endpoint: "/api/checkout/video" | "/api/checkout/counselling";
  payload: Record<string, string>;
  children: React.ReactNode;
  className?: string;
};

export function CheckoutButton({ endpoint, payload, children, className = "btn btn-accent w-full" }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function pay() {
    setBusy(true);
    setError("");
    try {
      await loadCheckout();
      const response = await post(endpoint, payload);
      const order = await response.json();
      if (!response.ok) {
        setError(order.error ?? "The payment couldn’t be started.");
        setBusy(false);
        router.refresh();
        return;
      }

      const result = `/payment/result?order=${encodeURIComponent(order.orderId)}`;
      let failed = false;
      let paid = false;
      const checkout = new window.Razorpay!({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amount,
        currency: "INR",
        name: brand.name,
        description: String(order.description).slice(0, 250),
        prefill: order.prefill,
        theme: { color: "#0e4a4d" },
        handler: async (r: RazorpaySuccess) => {
          paid = true;
          // the result page shows only what the server has verified
          await post("/api/checkout/verify", {
            orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature,
          }).catch(() => {});
          router.push(result);
        },
        modal: {
          ondismiss: async () => {
            if (paid) return;
            await post("/api/checkout/dismiss", { orderId: order.orderId, outcome: failed ? "failed" : "cancelled" }).catch(() => {});
            router.push(result);
          },
        },
      });
      checkout.on("payment.failed", () => {
        failed = true;
      });
      checkout.open();
    } catch {
      setError("The payment window couldn’t be opened. Check your connection and try again.");
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" className={className} onClick={pay} disabled={busy} aria-busy={busy}>
        {busy ? <LoaderCircle aria-hidden size={16} className="animate-spin" /> : <Lock aria-hidden size={15} />}
        {busy ? "Opening secure checkout…" : children}
      </button>
      {error && <p role="alert" className="field-error mt-2">{error}</p>}
    </div>
  );
}
