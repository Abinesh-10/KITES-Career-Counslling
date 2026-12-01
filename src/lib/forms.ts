import { z } from "zod";

export type ActionState = {
  ok?: boolean;
  message?: string;
  errors?: Record<string, string>;
  /** echoed back so the form keeps what was typed (never passwords) */
  values?: Record<string, string>;
};

const SECRET_FIELDS = /password/i;

export function parseForm<T extends z.ZodType>(schema: T, form: FormData) {
  const raw: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string" && !key.startsWith("$")) raw[key] = value;
  }
  const values = Object.fromEntries(Object.entries(raw).filter(([key]) => !SECRET_FIELDS.test(key)));
  const result = schema.safeParse(raw);
  if (result.success) return { data: result.data as z.output<T>, values, failure: null };

  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = String(issue.path[0] ?? "form");
    errors[key] ??= issue.message;
  }
  const failure: ActionState = { ok: false, message: "Please check the highlighted fields.", errors, values };
  return { data: null, values, failure };
}

export const emailField = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address."));
export const passwordField = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(72, "Use 72 characters or fewer.")
  .regex(/[A-Za-z]/, "Include at least one letter.")
  .regex(/\d/, "Include at least one number.");
export const nameField = z.string().trim().min(2, "Enter your full name.").max(120, "That name is too long.");
export const phoneField = z
  .string()
  .trim()
  .regex(/^(\+?[0-9][0-9 -]{8,17})?$/, "Enter a valid phone number, or leave it blank.");
export const uuidField = z.uuid("Invalid reference.");
