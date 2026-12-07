/** Helpers for paying by UPI directly (no payment gateway). Pure functions, so they are easy to test. */

/** A UPI ID such as name@bank. Letters, digits, dots, hyphens and underscores before the @. */
const UPI_ID = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9.-]{1,48}$/;
export const isUpiId = (value: string) => UPI_ID.test(value);

/** The 12-digit UTR (bank reference) a UPI app shows after paying. Spaces are ignored. */
export const cleanUtr = (value: string) => value.replace(/\s+/g, "");
export const isUtr = (value: string) => /^\d{12}$/.test(value);

/** A short code the student sees on the payment screen and the admin sees beside the claim. */
export const upiReference = (orderId: string) => `KITES-${orderId.replace(/[^a-z0-9]/gi, "").slice(-8).toUpperCase()}`;

/** The upi://pay link a UPI app opens. Encoded by hand: apps expect %20, not "+". */
export function upiLink(input: { upiId: string; payeeName: string; amountPaise: number; reference: string }) {
  const parts: Record<string, string> = {
    pa: input.upiId,
    pn: input.payeeName || "KITES",
    am: (input.amountPaise / 100).toFixed(2),
    cu: "INR",
    tn: input.reference,
  };
  return `upi://pay?${Object.entries(parts).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join("&")}`;
}

export const PROOF_MAX_BYTES = 4 * 1024 * 1024;

/** What an uploaded screenshot really is, from its first bytes (the browser's label is not trusted). */
export function sniffImage(bytes: Uint8Array): { type: "image/jpeg" | "image/png" | "image/webp"; ext: "jpg" | "png" | "webp" } | null {
  const at = (index: number, ...values: number[]) => values.every((value, i) => bytes[index + i] === value);
  if (at(0, 0xff, 0xd8, 0xff)) return { type: "image/jpeg", ext: "jpg" };
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { type: "image/png", ext: "png" };
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return { type: "image/webp", ext: "webp" };
  return null;
}
