import { z } from "zod";

/** A price typed in rupees, converted to integer paise. */
export const rupeesField = z
  .string()
  .trim()
  .regex(/^\d{1,5}(\.\d{1,2})?$/, "Enter an amount in rupees, such as 199.")
  .transform((value) => Math.round(Number(value) * 100))
  .refine((paise) => paise >= 100, "The price must be at least ₹1.");

export const intField = (min: number, max: number) =>
  z
    .string()
    .trim()
    .regex(/^\d+$/, `Enter a whole number from ${min} to ${max}.`)
    .transform(Number)
    .refine((n) => n >= min && n <= max, `Enter a number from ${min} to ${max}.`);

export const slugify = (value: string) =>
  value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "video";

/** Identifies an image by its content; the browser-supplied type isn't trusted. */
export function imageType(bytes: Uint8Array) {
  const starts = (signature: number[], at = 0) => signature.every((b, i) => bytes[at + i] === b);
  if (starts([0xff, 0xd8, 0xff])) return { mime: "image/jpeg", extension: "jpg" };
  if (starts([0x89, 0x50, 0x4e, 0x47])) return { mime: "image/png", extension: "png" };
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) {
    return { mime: "image/webp", extension: "webp" };
  }
  return null;
}
