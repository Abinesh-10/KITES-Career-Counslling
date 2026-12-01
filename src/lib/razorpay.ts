import "server-only";
import { isRazorpayConfigured, serverEnv } from "@/lib/env.server";

const API = "https://api.razorpay.com/v1";

async function call<T>(path: string, body?: unknown): Promise<T> {
  if (!isRazorpayConfigured()) throw new Error("Razorpay is not configured. See .env.example.");
  const { keyId, keySecret } = serverEnv.razorpay;
  const response = await fetch(`${API}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error("Razorpay error", response.status, detail.slice(0, 500));
    throw new Error("The payment gateway request failed.");
  }
  return (await response.json()) as T;
}

export type RazorpayPayment = {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: "created" | "authorized" | "captured" | "refunded" | "failed";
};

export const createOrder = (amountPaise: number, receipt: string, notes: Record<string, string>) =>
  call<{ id: string }>("/orders", { amount: amountPaise, currency: "INR", receipt, notes });

export const fetchPayment = (paymentId: string) =>
  call<RazorpayPayment>(`/payments/${encodeURIComponent(paymentId)}`);

export const capturePayment = (paymentId: string, amountPaise: number) =>
  call<RazorpayPayment>(`/payments/${encodeURIComponent(paymentId)}/capture`, { amount: amountPaise, currency: "INR" });
