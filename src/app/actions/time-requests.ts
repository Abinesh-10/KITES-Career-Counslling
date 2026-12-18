"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { requireAdmin, requireUser } from "@/lib/auth";
import { parseForm, uuidField, type ActionState } from "@/lib/forms";
import { getUpiSettings } from "@/lib/data/upi";
import { isRazorpayConfigured } from "@/lib/env.server";
import { notifyTimeDecision, notifyTimeRequested } from "@/lib/notify";
import { checkRequestedTime, overlapsOwnBooking, REQUEST_MAX_PENDING, type HeldOrBooked } from "@/lib/time-request";
import { createAdminClient } from "@/lib/supabase/admin";

// Server Actions are public HTTP endpoints: students act on their own requests, admins on any.

const refresh = () => {
  revalidatePath("/dashboard", "layout");
  revalidatePath("/admin", "layout");
};

const requestSchema = z.object({
  serviceId: uuidField,
  day: z.string({ error: "Choose a day." }).regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a day."),
  time: z.string({ error: "Choose a time." }).regex(/^\d{2}:\d{2}$/, "Choose a time."),
  note: z.string().trim().max(1000, "Please keep the note under 1000 characters.").default(""),
});

/** A student asks for a time that isn't listed. Nothing is booked; the counsellor decides. */
export async function requestTime(_: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireUser("/counselling");
  const { data, failure } = parseForm(requestSchema, form);
  if (!data) return failure;

  const db = createAdminClient();
  const { data: service } = await db.from("counselling_services")
    .select("id, title, type, duration_minutes, is_active").eq("id", data.serviceId).maybeSingle();
  if (!service || !service.is_active || service.type !== "individual") {
    return { ok: false, message: "Times can only be requested for one-to-one sessions." };
  }
  const checked = checkRequestedTime(data.day, data.time, service.duration_minutes);
  if (!checked.ok) return { ok: false, message: checked.message, errors: { day: checked.message } };

  const startsAt = checked.startsAt;
  const endsAt = new Date(Date.parse(startsAt) + service.duration_minutes * 60_000).toISOString();
  const { data: off, error: offError } = await db.rpc("is_day_off", { p_starts: startsAt, p_ends: endsAt });
  if (offError) throw new Error(offError.message);
  if (off) return { ok: false, message: "Kitez isn’t available then. Please choose another day or time.", errors: { day: "Not available." } };

  // a time the student already holds or has booked (or one that overlaps it) needs no request
  const { data: mine, error: mineError } = await db.from("counselling_bookings")
    .select("status, hold_expires_at, slot:counselling_slots(starts_at, ends_at, status)")
    .eq("user_id", viewer.id).in("status", ["held", "confirmed"]);
  if (mineError) throw new Error(mineError.message);
  if (overlapsOwnBooking((mine ?? []) as HeldOrBooked[], startsAt, endsAt)) return { ok: false, message: "You already have a session at or around that time. Check My bookings, or choose another time.", errors: { day: "Already booked." } };

  const { count } = await db.from("time_requests").select("id", { count: "exact", head: true })
    .eq("user_id", viewer.id).eq("status", "pending").gt("starts_at", new Date().toISOString());
  if ((count ?? 0) >= REQUEST_MAX_PENDING) {
    return { ok: false, message: `You already have ${REQUEST_MAX_PENDING} requests waiting. Please wait for an answer, or cancel one in My bookings.` };
  }

  const { error } = await db.from("time_requests").insert({
    user_id: viewer.id, service_id: service.id, starts_at: startsAt, student_note: data.note,
  });
  if (error?.code === "23505") return { ok: false, message: "You have already asked for that time. Kitez will reply soon." };
  if (error?.code === "PGRST205" || error?.code === "42P01") return { ok: false, message: "Asking for another time isn’t switched on yet. Please choose a listed time, or contact Kitez." };
  if (error) throw new Error(error.message);

  refresh();
  after(() => notifyTimeRequested({ student: viewer.fullName || viewer.email, service: service.title, startsAt, note: data.note }));
  return { ok: true, message: "Request sent. It isn’t booked yet: Kitez will look at it and tell you by email, and you can see it in My bookings." };
}

export async function cancelTimeRequest(_: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireUser("/dashboard/bookings");
  const id = uuidField.safeParse(form.get("id"));
  if (!id.success) return { ok: false, message: "Request not found." };
  const { data, error } = await createAdminClient().from("time_requests")
    .update({ status: "cancelled", decided_at: new Date().toISOString() })
    .eq("id", id.data).eq("user_id", viewer.id).eq("status", "pending").select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) return { ok: false, message: "This request has already been answered." };
  refresh();
  return { ok: true, message: "Request cancelled." };
}

// ── The counsellor ──────────────────────────────────────────

const APPROVE_REFUSALS: Record<string, string> = {
  not_pending: "This request has already been answered.",
  unavailable: "This session type is no longer offered, so it can’t be approved.",
  past: "That time has already passed. Decline it, or ask the student for another time.",
  day_off: "That day is marked off. Decline it, or remove the off day first.",
  busy: "You already have something at that time.",
  full: "Someone else has that time.",
  time_clash: "The student already has a session that overlaps it.",
  too_many_holds: "The student has two other unpaid times waiting. Ask them to finish one first.",
};

const decisionSchema = z.object({ id: uuidField, reply: z.string().trim().max(500, "Please keep the message under 500 characters.").default("") });

export async function approveTimeRequest(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { data, failure } = parseForm(decisionSchema, form);
  if (!data) return failure;
  // approving holds the time and tells the student to pay, so there must be a way to pay
  if (!isRazorpayConfigured() && !(await getUpiSettings())) {
    return { ok: false, message: "Nobody can pay yet, so the time would be held for nothing. Turn on UPI in Settings (or connect Razorpay) first, or decline and arrange it by message." };
  }
  const db = createAdminClient();
  const { data: result, error } = await db.rpc("approve_time_request", { p_request_id: data.id, p_hold_hours: 48 });
  if (error) throw new Error(error.message);
  if (result.result !== "ok") return { ok: false, message: APPROVE_REFUSALS[result.result] ?? "This request can’t be approved." };
  if (data.reply) await db.from("time_requests").update({ admin_reply: data.reply }).eq("id", data.id);
  refresh();
  revalidatePath("/counselling");
  after(() => notifyTimeDecision(data.id));
  return { ok: true, message: "Approved. The time is held for the student for 48 hours, and they have been told to pay." };
}

export async function declineTimeRequest(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { data, failure } = parseForm(decisionSchema, form);
  if (!data) return failure;
  const { data: rows, error } = await createAdminClient().from("time_requests")
    .update({ status: "declined", admin_reply: data.reply, decided_at: new Date().toISOString() })
    .eq("id", data.id).eq("status", "pending").select("id");
  if (error) throw new Error(error.message);
  if (!rows?.length) return { ok: false, message: "This request has already been answered." };
  refresh();
  after(() => notifyTimeDecision(data.id));
  return { ok: true, message: "Declined. The student has been told." };
}
