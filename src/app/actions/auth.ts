"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { isSupabaseConfigured, publicEnv } from "@/lib/env";
import { emailField, nameField, parseForm, passwordField, phoneField, type ActionState } from "@/lib/forms";
import { safeNextPath } from "@/lib/safe-redirect";
import { createClient } from "@/lib/supabase/server";

const NOT_CONFIGURED: ActionState = {
  ok: false,
  message: "Accounts aren’t available yet: the database connection has not been configured.",
};

const matching = <T extends { password: string; confirmPassword: string }>(v: T) => v.password === v.confirmPassword;
const MISMATCH = { message: "The passwords don’t match.", path: ["confirmPassword"] };

const registerSchema = z
  .object({
    fullName: nameField, email: emailField, phone: phoneField, password: passwordField, confirmPassword: z.string(),
    acceptTerms: z.literal("on", { error: "Please confirm this to create an account." }),
    ageGroup: z.enum(["adult", "minor"], { error: "Choose your age." }),
    parentName: z.string().trim().max(120, "That name is too long.").default(""),
    parentPhone: phoneField.default(""),
    parentConsent: z.string().optional(),
  })
  .refine(matching, MISMATCH)
  // a student under 18 can only register with a parent or guardian's details and consent
  .superRefine((v, context) => {
    if (v.ageGroup !== "minor") return;
    const need = (path: string, message: string) => context.addIssue({ code: "custom", path: [path], message });
    if (v.parentName.length < 2) need("parentName", "Enter your parent or guardian’s name.");
    if (!v.parentPhone) need("parentPhone", "Enter your parent or guardian’s phone number.");
    if (v.parentConsent !== "on") need("parentConsent", "Your parent or guardian needs to agree before you can register.");
  });

export async function register(_: ActionState, form: FormData): Promise<ActionState> {
  const { data, values, failure } = parseForm(registerSchema, form);
  if (failure) return failure;
  if (!isSupabaseConfigured) return { ...NOT_CONFIGURED, values };

  const next = safeNextPath(form.get("next"));
  const supabase = await createClient();
  const { data: result, error } = await supabase.auth.signUp({
    email: data.email,
    password: data.password,
    options: {
      data: {
        full_name: data.fullName, phone: data.phone, accepted_terms: true, age_group: data.ageGroup,
        // parent details are kept only for students under 18
        ...(data.ageGroup === "minor" && { parent_name: data.parentName, parent_phone: data.parentPhone, parent_consent: true }),
      },
      emailRedirectTo: `${publicEnv.siteUrl}/auth/confirm?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) {
    console.error("signUp failed", error.code);
    const message =
      error.code === "over_email_send_rate_limit" || error.status === 429
        ? "Too many attempts. Please wait a few minutes and try again."
        : error.code === "weak_password"
          ? "Please choose a stronger password."
          : "We couldn’t create the account. If you already have one, log in or reset your password.";
    return { ok: false, message, values };
  }
  if (result.session) redirect(next);
  return {
    ok: true,
    message: "Check your email for a confirmation link. If you already have an account, log in or reset your password instead.",
  };
}

const loginSchema = z.object({ email: emailField, password: z.string().min(1, "Enter your password.") });

export async function logIn(_: ActionState, form: FormData): Promise<ActionState> {
  const { data, values, failure } = parseForm(loginSchema, form);
  if (failure) return failure;
  if (!isSupabaseConfigured) return { ...NOT_CONFIGURED, values };

  const supabase = await createClient();
  const { data: result, error } = await supabase.auth.signInWithPassword(data);
  if (error) {
    const message =
      error.code === "email_not_confirmed"
        ? "Please confirm your email address first, using the link we sent you."
        : error.status === 429
          ? "Too many attempts. Please wait a few minutes and try again."
          : "The email or password is incorrect.";
    return { ok: false, message, values };
  }

  let next = safeNextPath(form.get("next"), "");
  if (!next) {
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", result.user.id).maybeSingle();
    next = profile?.role === "admin" ? "/admin" : "/dashboard";
  }
  revalidatePath("/", "layout");
  redirect(next);
}

export async function signOut() {
  if (isSupabaseConfigured) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  revalidatePath("/", "layout");
  redirect("/");
}

export async function requestPasswordReset(_: ActionState, form: FormData): Promise<ActionState> {
  const { data, values, failure } = parseForm(z.object({ email: emailField }), form);
  if (failure) return failure;
  if (!isSupabaseConfigured) return { ...NOT_CONFIGURED, values };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(data.email, {
    redirectTo: `${publicEnv.siteUrl}/auth/confirm?next=/reset-password`,
  });
  if (error) console.error("resetPasswordForEmail failed", error.code);
  // same answer either way, so this form can't be used to discover accounts
  return { ok: true, message: "If an account exists for that address, a reset link is on its way." };
}

const newPasswordSchema = z
  .object({ password: passwordField, confirmPassword: z.string() })
  .refine(matching, MISMATCH);

export async function updatePassword(_: ActionState, form: FormData): Promise<ActionState> {
  const { data, failure } = parseForm(newPasswordSchema, form);
  if (failure) return failure;
  await requireUser("/reset-password");

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: data.password });
  if (error) {
    return {
      ok: false,
      message:
        error.code === "same_password"
          ? "Choose a password different from your current one."
          : "The password couldn’t be changed. Request a new reset link and try again.",
    };
  }
  return { ok: true, message: "Your password has been changed." };
}

export async function updateProfile(_: ActionState, form: FormData): Promise<ActionState> {
  const { data, values, failure } = parseForm(z.object({ fullName: nameField, phone: phoneField }), form);
  if (failure) return failure;
  const viewer = await requireUser("/dashboard/profile");

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: data.fullName, phone: data.phone })
    .eq("id", viewer.id);
  if (error) return { ok: false, message: "Your profile couldn’t be saved. Please try again.", values };
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: "Profile saved.", values };
}
