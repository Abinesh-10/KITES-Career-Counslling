"use client";

import { Check, Copy, LoaderCircle, Smartphone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { formatPrice } from "@/lib/format";
import { PROOF_MAX_BYTES } from "@/lib/upi";

type Order = {
  paymentId: string; orderId: string; amount: number; description: string; upiId: string; payeeName: string;
  reference: string; link: string; qr: string; claimPending: boolean;
};

type Props = {
  endpoint: "/api/checkout/video" | "/api/checkout/counselling";
  payload: Record<string, string>;
  /** the only way to pay (online payment is switched off), so the button is not a small link */
  primary?: boolean;
  children?: React.ReactNode;
};

/** Phone screenshots can be several MB; a smaller JPEG is just as readable to the counsellor. */
async function shrink(file: File) {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    return blob && blob.size < file.size ? new File([blob], "payment.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

export function UpiPay({ endpoint, payload, primary = false, children }: Props) {
  const router = useRouter();
  const ids = { utr: useId(), proof: useId() };
  const [order, setOrder] = useState<Order | null>(null);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  async function open() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, method: "upi" }),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(body.error ?? "UPI payment couldn’t be started.");
        router.refresh();
      } else {
        setOrder(body);
      }
    } catch {
      setError("UPI payment couldn’t be started. Check your connection and try again.");
    }
    setBusy(false);
  }

  async function copyId() {
    try {
      await navigator.clipboard.writeText(order!.upiId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* the ID is shown on screen, so it can be copied by hand */
    }
  }

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const proof = form.get("proof");
    setError("");
    if (!(proof instanceof File) || proof.size === 0) return setError("Attach a screenshot of the payment.");
    setSending(true);
    try {
      const small = await shrink(proof);
      if (small.size > PROOF_MAX_BYTES) {
        setError("That screenshot is too large. Use one under 4 MB.");
        return setSending(false);
      }
      form.set("proof", small);
      form.set("paymentId", order!.paymentId);
      const response = await fetch("/api/upi/claim", { method: "POST", body: form });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(body.error ?? "Your details couldn’t be sent. Please try again.");
        return setSending(false);
      }
      router.push(`/payment/result?order=${encodeURIComponent(order!.orderId)}`);
    } catch {
      setError("Your details couldn’t be sent. Check your connection and try again.");
      setSending(false);
    }
  }

  if (!order) {
    return (
      <div>
        <button
          type="button" onClick={open} disabled={busy} aria-busy={busy}
          className={primary ? "btn btn-accent w-full" : "text-link py-1 text-sm"}
        >
          {busy && <LoaderCircle aria-hidden size={14} className="mr-1.5 inline animate-spin" />}
          {children ?? "Pay by UPI instead"}
        </button>
        {error && <p role="alert" className="field-error mt-2">{error}</p>}
      </div>
    );
  }

  return (
    <section aria-label="Pay by UPI" className="space-y-4 rounded-md border border-line bg-surface p-4 text-sm">
      <div>
        <h3 className="font-display text-lg font-extrabold text-brand">Pay {formatPrice(order.amount)} by UPI</h3>
        <p className="mt-1 leading-6 text-muted">
          Pay the exact amount, then send us the reference number and a screenshot. Your {endpoint.endsWith("counselling") ? "booking" : "video"} unlocks once KITES has checked the payment, which can take a few hours.
        </p>
      </div>

      {order.claimPending ? (
        <p className="rounded-sm bg-wash p-3 font-medium text-brand">
          You’ve already sent the details for this payment.{" "}
          <Link href={`/payment/result?order=${encodeURIComponent(order.orderId)}`} className="text-link">See its status</Link>
        </p>
      ) : (
        <>
          <ol className="list-decimal space-y-4 pl-5 leading-6 marker:font-bold">
            <li>
              <p className="font-semibold">Pay {formatPrice(order.amount)}</p>
              <a href={order.link} className="btn btn-primary mt-2 w-full sm:w-auto">
                <Smartphone aria-hidden size={15} /> Open my UPI app
              </a>
              <div className="mt-3 flex flex-wrap items-center gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element -- a generated QR code, not a photo */}
                <img src={order.qr} alt={`QR code to pay ${formatPrice(order.amount)} to ${order.payeeName || "KITES"}`} width={168} height={168} className="rounded-sm border border-line bg-white" />
                <div className="min-w-0">
                  <p className="text-muted">Or scan with any UPI app, or pay to:</p>
                  <p className="mt-1 break-all font-bold">{order.upiId}</p>
                  {order.payeeName && <p className="text-muted">{order.payeeName}</p>}
                  <button type="button" onClick={copyId} className="text-link mt-1 inline-flex items-center gap-1.5 py-1">
                    {copied ? <Check aria-hidden size={14} /> : <Copy aria-hidden size={14} />}
                    {copied ? "Copied" : "Copy UPI ID"}
                  </button>
                </div>
              </div>
              <p className="mt-2 text-muted">Reference to put in the note: <strong>{order.reference}</strong></p>
            </li>
            <li>
              <p className="font-semibold">Send us the proof</p>
              <form onSubmit={send} className="mt-2 space-y-3">
                <div className="field">
                  <label htmlFor={ids.utr} className="label">UTR / reference number (12 digits)</label>
                  <input
                    id={ids.utr} name="utr" className="input" inputMode="numeric" autoComplete="off"
                    maxLength={14} pattern="[0-9 ]{12,14}" required
                  />
                  <p className="hint">Shown in your UPI app after paying, also called UPI Ref No. or Transaction ID.</p>
                </div>
                <div className="field">
                  <label htmlFor={ids.proof} className="label">Screenshot of the payment</label>
                  <input id={ids.proof} name="proof" type="file" accept="image/jpeg,image/png,image/webp" className="input" required />
                </div>
                <button type="submit" className="btn btn-accent w-full" disabled={sending} aria-busy={sending}>
                  {sending && <LoaderCircle aria-hidden size={16} className="animate-spin" />}
                  {sending ? "Sending…" : "I’ve paid. Send for checking"}
                </button>
              </form>
            </li>
          </ol>
          <p className="text-xs leading-5 text-muted">
            Only send this after you have really paid. KITES checks every payment against its bank record, and a wrong reference number will be rejected.
          </p>
        </>
      )}
      {error && <p role="alert" className="field-error">{error}</p>}
    </section>
  );
}
