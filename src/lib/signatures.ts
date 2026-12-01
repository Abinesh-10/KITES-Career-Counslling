/** Pure signing and verification helpers for Razorpay and Bunny Stream. */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const hmacHex = (secret: string, payload: string) => createHmac("sha256", secret).update(payload).digest("hex");
const sha256Hex = (value: string) => createHash("sha256").update(value).digest("hex");

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Razorpay Checkout callback: HMAC-SHA256 of "order_id|payment_id" with the key secret. */
export function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string, keySecret: string) {
  if (!keySecret || !signature) return false;
  return safeEqual(hmacHex(keySecret, `${orderId}|${paymentId}`), signature);
}

/** Razorpay webhook: HMAC-SHA256 of the raw request body with the webhook secret. */
export function verifyWebhookSignature(rawBody: string, signature: string, webhookSecret: string) {
  if (!webhookSecret || !signature) return false;
  return safeEqual(hmacHex(webhookSecret, rawBody), signature);
}

/** Bunny embed view token: SHA256_HEX(token_key + video_id + expires). */
export const bunnyEmbedToken = (tokenKey: string, videoId: string, expires: number) =>
  sha256Hex(`${tokenKey}${videoId}${expires}`);

/** Bunny TUS presigned upload: SHA256_HEX(library_id + api_key + expires + video_id). */
export const bunnyUploadSignature = (libraryId: string, apiKey: string, expires: number, videoId: string) =>
  sha256Hex(`${libraryId}${apiKey}${expires}${videoId}`);
