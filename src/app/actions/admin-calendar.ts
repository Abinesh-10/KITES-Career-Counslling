"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { addDays, dayRange, dayStart, isDay, istDay } from "@/lib/calendar-core";
import { istLocalToIso } from "@/lib/format";
import { parseForm, type ActionState } from "@/lib/forms";
import { syncOffDays, syncPeriods, syncSlots, syncWeekly } from "@/lib/google-calendar";
import { isGoogleCalendarConfigured } from "@/lib/env.server";
import { notifySessionCancelled, notifySessionMoved } from "@/lib/notify";
import { createAdminClient } from "@/lib/supabase/admin";

// Server Actions are public HTTP endpoints: every export starts with requireAdmin().

const MAX_DAYS = 92;

const offSchema = z.object({
  from: z.string().refine(isDay, "Choose a date."),
  to: z.string().optional(),
  note: z.string().trim().max(200, "Keep the note under 200 characters."),
});

export async function markDaysOff(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { data, values, failure } = parseForm(offSchema, form);
  if (failure) return failure;
  const to = data.to || data.from;
  const invalid = (field: string, message: string): ActionState =>
    ({ ok: false, message: "Please check the highlighted fields.", errors: { [field]: message }, values });

  if (data.from < istDay(new Date())) return invalid("from", "Choose today or a later date.");
  const days = dayRange(data.from, to, MAX_DAYS);
  if (!days) return invalid("to", `The last day must not be before the first, and at most ${MAX_DAYS} days.`);

  const db = createAdminClient();
  const { error } = await db.from("closed_days").upsert(days.map((day) => ({ day, note: data.note })));
  if (error) return { ok: false, message: "The days couldn’t be marked off.", values };
  revalidatePath("/", "layout");
  after(() => syncOffDays(days));

  // existing appointments are never cancelled automatically: report them instead
  const affected = await db
    .from("counselling_bookings")
    .select("id, slot:counselling_slots!inner(starts_at, status)", { count: "exact", head: true })
    .eq("status", "confirmed").eq("slot.status", "open")
    .gte("slot.starts_at", dayStart(data.from).toISOString())
    .lt("slot.starts_at", dayStart(addDays(to, 1)).toISOString());

  const done = `${days.length === 1 ? "Day" : `${days.length} days`} marked off. No new bookings can be made.`;
  if (affected.error) return { ok: true, message: `${done} Check the calendar for existing appointments.` };
  if (affected.count) {
    return {
      ok: true,
      message: `${done} ${affected.count} confirmed ${affected.count === 1 ? "booking is" : "bookings are"} still on ${days.length === 1 ? "this day" : "these days"}: reschedule or cancel in Bookings, and tell the students.`,
    };
  }
  return { ok: true, message: done };
}

export async function reopenDay(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const day = String(form.get("day") ?? "");
  if (!isDay(day)) return { ok: false, message: "Invalid date." };
  const { error } = await createAdminClient().from("closed_days").delete().eq("day", day);
  if (error) return { ok: false, message: "The day couldn’t be reopened." };
  revalidatePath("/", "layout");
  after(() => syncOffDays([day]));
  return { ok: true, message: "Day reopened. Open slots on it can be booked again." };
}

const periodSchema = z.object({
  day: z.string().refine(isDay, "Choose a date."),
  from: z.string().regex(/^\d{2}:\d{2}$/, "Choose a start time."),
  to: z.string().regex(/^\d{2}:\d{2}$/, "Choose an end time."),
  note: z.string().trim().max(200, "Keep the note under 200 characters."),
});

/** The counsellor is free on a date but not between two times. */
export async function markTimeOff(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { data, values, failure } = parseForm(periodSchema, form);
  if (failure) return failure;
  const invalid = (field: string, message: string): ActionState =>
    ({ ok: false, message: "Please check the highlighted fields.", errors: { [field]: message }, values });

  const startsAt = istLocalToIso(`${data.day}T${data.from}`);
  const endsAt = istLocalToIso(`${data.day}T${data.to}`);
  if (!startsAt || !endsAt) return invalid("day", "Choose a valid date and times.");
  if (endsAt <= startsAt) return invalid("to", "The end time must be after the start time.");
  if (endsAt <= new Date().toISOString()) return invalid("day", "Choose hours that haven’t passed yet.");

  const db = createAdminClient();
  const { data: row, error } = await db.from("closed_periods")
    .insert({ starts_at: startsAt, ends_at: endsAt, note: data.note }).select("id").single();
  if (error) return { ok: false, message: "The hours couldn’t be marked unavailable.", values };
  revalidatePath("/", "layout");
  after(() => syncPeriods([row.id]));

  const affected = await db
    .from("counselling_bookings")
    .select("id, slot:counselling_slots!inner(starts_at, ends_at, status)", { count: "exact", head: true })
    .eq("status", "confirmed").eq("slot.status", "open")
    .lt("slot.starts_at", endsAt).gt("slot.ends_at", startsAt);
  const done = "Those hours are marked unavailable. No new bookings can be made in them.";
  if (affected.error) return { ok: true, message: `${done} Check “Students to look after” for existing appointments.` };
  if (affected.count) {
    return {
      ok: true,
      message: `${done} ${affected.count} confirmed ${affected.count === 1 ? "booking falls" : "bookings fall"} in these hours. See “Students to look after” above to move or cancel ${affected.count === 1 ? "it" : "them"}.`,
    };
  }
  return { ok: true, message: done };
}

export async function reopenPeriod(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.string().uuid().safeParse(form.get("id"));
  if (!id.success) return { ok: false, message: "Invalid entry." };
  const { error } = await createAdminClient().from("closed_periods").delete().eq("id", id.data);
  if (error) return { ok: false, message: "The hours couldn’t be reopened." };
  revalidatePath("/", "layout");
  after(() => syncPeriods([id.data]));
  return { ok: true, message: "Hours reopened. Open slots in them can be booked again." };
}

const MOVE_ERRORS: Record<string, string> = {
  unavailable: "That time is no longer free. Choose another.",
  not_confirmed: "This session can’t be moved any more. Refresh the page.",
  different_service: "Choose a time for the same service.",
  already_booked: "The student already has a session at that time.",
  full: "That time is full. Choose another.",
};

/** Moves a booked session to another open time, then shows the counsellor how to tell the student. */
export async function moveSession(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = z.object({ bookingId: z.string().uuid(), slotId: z.string().uuid() }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "Choose a new day and time." };
  const db = createAdminClient();
  const before = await db.from("counselling_bookings").select("slot_id, slot:counselling_slots(starts_at)").eq("id", parsed.data.bookingId).maybeSingle();
  if (!before.data) return { ok: false, message: "Booking not found." };
  const previousStart = (before.data.slot as unknown as { starts_at: string } | null)?.starts_at ?? null;

  const { data, error } = await db.rpc("reschedule_booking", { p_booking_id: parsed.data.bookingId, p_new_slot_id: parsed.data.slotId });
  if (error) return { ok: false, message: "The session couldn’t be moved. Please try again." };
  if (data.result !== "ok") return { ok: false, message: MOVE_ERRORS[data.result] ?? "The session couldn’t be moved." };

  const moved = await db.from("counselling_slots").select("starts_at").eq("id", parsed.data.slotId).single();
  revalidatePath("/", "layout");
  const oldSlot = before.data.slot_id as string;
  after(() => syncSlots([parsed.data.slotId, oldSlot]));
  after(() => notifySessionMoved(parsed.data.bookingId, previousStart, "kites"));
  const day = istDay(moved.data?.starts_at ?? new Date());
  redirect(`/admin/calendar?month=${day.slice(0, 7)}&day=${day}&moved=${parsed.data.bookingId}&from=${encodeURIComponent(oldSlot)}`);
}

/** Cancels a student's session because the counsellor can't take it, and puts any payment on the refund list. */
export async function cancelForRefund(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.string().uuid().safeParse(form.get("bookingId"));
  if (!id.success) return { ok: false, message: "Invalid booking." };
  const db = createAdminClient();
  const { data, error } = await db.from("counselling_bookings")
    .update({ status: "cancelled", cancelled_at: new Date().toISOString(), hold_expires_at: null })
    .eq("id", id.data).eq("status", "confirmed").select("slot_id");
  if (error || !data.length) return { ok: false, message: "This booking can’t be cancelled." };
  const refund = await db.from("payments")
    .update({ status: "needs_refund", failure_reason: "Session cancelled by KITES" })
    .eq("booking_id", id.data).eq("status", "paid").select("id");
  revalidatePath("/", "layout");
  after(() => syncSlots(data.map((b) => b.slot_id)));
  after(() => notifySessionCancelled(id.data));
  return {
    ok: true,
    message: refund.data?.length
      ? "Session cancelled. It is listed under Revenue, Refund due."
      : "Session cancelled.",
  };
}

/** Repairs Google Calendar after a missed update. */
export async function syncCalendarNow(): Promise<ActionState> {
  await requireAdmin();
  if (!isGoogleCalendarConfigured()) return { ok: false, message: "Google Calendar isn’t connected." };
  const db = createAdminClient();
  const [slots, off, away, weekly] = await Promise.all([
    db.from("counselling_slots")
      .select("id, bookings:counselling_bookings!inner(id)")
      .gte("ends_at", new Date().toISOString())
      .order("starts_at")
      .limit(200),
    db.from("closed_days").select("day").gte("day", istDay(new Date())).order("day").limit(400),
    db.from("closed_periods").select("id").gte("ends_at", new Date().toISOString()).order("starts_at").limit(400),
    db.from("weekly_closures").select("id"),
  ]);
  if (slots.error || off.error || away.error || weekly.error) return { ok: false, message: "The sessions and off days couldn’t be read." };
  if (!slots.data.length && !off.data.length && !away.data.length && !weekly.data.length) return { ok: true, message: "There are no upcoming sessions, off days or unavailable hours to send." };

  const [sessions, days, hours, repeats] = await Promise.all([
    syncSlots(slots.data.map((slot) => slot.id)),
    syncOffDays(off.data.map((row) => row.day)),
    syncPeriods(away.data.map((row) => row.id)),
    syncWeekly(weekly.data.map((row) => row.id)),
  ]);
  const failed = sessions.failed + days.failed + hours.failed + repeats.failed;
  const total = slots.data.length + off.data.length + away.data.length + weekly.data.length;
  return failed
    ? { ok: false, message: `${failed} of ${total} items couldn’t be updated. Check the Google settings and calendar sharing.` }
    : { ok: true, message: `Sent ${slots.data.length} ${slots.data.length === 1 ? "session" : "sessions"}, ${off.data.length} off ${off.data.length === 1 ? "day" : "days"} ${away.data.length} unavailable ${away.data.length === 1 ? "period" : "periods"} and ${weekly.data.length} weekly ${weekly.data.length === 1 ? "rule" : "rules"}. Google Calendar is up to date.` };
}

const weeklySchema = z.object({
  weekday: z.coerce.number().int().min(1, "Choose a day.").max(7, "Choose a day."),
  span: z.enum(["day", "hours"]),
  from: z.string().optional(),
  to: z.string().optional(),
  note: z.string().trim().max(200, "Keep the note under 200 characters."),
});

/** Unavailable every week: a whole weekday, or some hours of it. */
export async function addWeekly(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { data, values, failure } = parseForm(weeklySchema, form);
  if (failure) return failure;
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  let from = "00:00";
  let to = "24:00";
  if (data.span === "hours") {
    if (!data.from || !clock.test(data.from)) return { ok: false, message: "Please check the highlighted fields.", errors: { from: "Choose a start time." }, values };
    if (!data.to || !clock.test(data.to)) return { ok: false, message: "Please check the highlighted fields.", errors: { to: "Choose an end time." }, values };
    if (data.to <= data.from) return { ok: false, message: "Please check the highlighted fields.", errors: { to: "The end time must be after the start time." }, values };
    from = data.from;
    to = data.to;
  }
  const db = createAdminClient();
  const { data: row, error } = await db.from("weekly_closures")
    .insert({ weekday: data.weekday, from_time: from, to_time: to, note: data.note }).select("id").single();
  if (error) return { ok: false, message: "The weekly time couldn’t be saved.", values };
  revalidatePath("/", "layout");
  after(() => syncWeekly([row.id]));
  return { ok: true, message: "Saved. This repeats every week. Check “Students to look after” for sessions already booked at these times." };
}

export async function removeWeekly(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.string().uuid().safeParse(form.get("id"));
  if (!id.success) return { ok: false, message: "Invalid entry." };
  const { error } = await createAdminClient().from("weekly_closures").delete().eq("id", id.data);
  if (error) return { ok: false, message: "It couldn’t be removed." };
  revalidatePath("/", "layout");
  after(() => syncWeekly([id.data]));
  return { ok: true, message: "Removed. Those times can be booked again." };
}
