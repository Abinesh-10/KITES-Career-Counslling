"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { intField } from "@/lib/admin-input";
import { allRows } from "@/lib/all-rows";
import { requireAdmin } from "@/lib/auth";
import { addDays, dayRange, dayStart, isDay, istDay } from "@/lib/calendar-core";
import { parseForm, uuidField, type ActionState } from "@/lib/forms";
import { getClosures } from "@/lib/data/availability";
import { busyTimes } from "@/lib/google-calendar";
import { createAdminClient } from "@/lib/supabase/admin";
import { DAY_END_HOUR, DAY_START_HOUR, planTimes } from "@/lib/timings";

// Server Actions are public HTTP endpoints: every export starts with requireAdmin().

const MAX_DAYS = 31;

const openSchema = z.object({
  serviceId: uuidField,
  from: z.string().refine(isDay, "Choose a date."),
  to: z.string().refine(isDay, "Choose a date."),
  fromHour: intField(DAY_START_HOUR, DAY_END_HOUR - 1),
  toHour: intField(DAY_START_HOUR + 1, DAY_END_HOUR),
  meetingDetails: z.string().trim().max(2000),
});

/** Opens back-to-back one-to-one times across a range of days in one step. */
export async function openTimes(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { data, values, failure } = parseForm(openSchema, form);
  if (failure) return failure;
  const invalid = (field: string, message: string): ActionState =>
    ({ ok: false, message: "Please check the highlighted fields.", errors: { [field]: message }, values });
  const fail = (message: string): ActionState => ({ ok: false, message, values });

  if (data.from < istDay(new Date())) return invalid("from", "Choose today or a later date.");
  const days = dayRange(data.from, data.to, MAX_DAYS);
  if (!days) return invalid("to", `The last day must not be before the first, and at most ${MAX_DAYS} days.`);
  if (data.toHour <= data.fromHour) return invalid("toHour", "Closing must be after opening.");

  const db = createAdminClient();
  const service = await db.from("counselling_services")
    .select("type, duration_minutes").eq("id", data.serviceId).maybeSingle();
  if (!service.data || service.data.type !== "individual") return fail("Times can be opened in bulk for one-to-one services only.");

  const rangeStart = dayStart(data.from).toISOString();
  const rangeEnd = dayStart(addDays(data.to, 1)).toISOString();
  const [closures, existing, busy] = await Promise.all([
    getClosures(db),
    allRows<{ starts_at: string; ends_at: string }>((a, b) => db.from("counselling_slots")
      .select("starts_at, ends_at").eq("service_id", data.serviceId).eq("status", "open")
      .lt("starts_at", rangeEnd).gt("ends_at", rangeStart).order("starts_at").range(a, b)),
    // null means Google isn't connected or couldn't be reached
    busyTimes(rangeStart, rangeEnd),
  ]);
  if (existing.error) return fail("Nothing was added. Please try again.");

  // off days, unavailable hours and weekly closures all count, the same as when a student books
  const closed = new Set(closures.offDays.map((row) => row.day).filter((day) => day >= data.from && day <= data.to));
  const wanted = planTimes({
    days: days.filter((day) => !closed.has(day)),
    fromHour: data.fromHour, toHour: data.toHour, minutes: service.data.duration_minutes,
    taken: [...existing.data.map((s) => ({ start: s.starts_at, end: s.ends_at })), ...(busy ?? [])],
  });
  const planned = wanted.filter((t) => !closures.closed({ startsAt: t.startsAt, endsAt: t.endsAt }));
  const skippedOff = closed.size ? ` ${closed.size} off ${closed.size === 1 ? "day was" : "days were"} skipped.` : "";
  if (!planned.length) return { ok: false, message: `No new times to add: they already exist, or are past, off or busy.${skippedOff}`, values };

  let added = 0;
  for (let at = 0; at < planned.length; at += 500) {
    // a cancelled time keeps its place, so it is skipped rather than reopened
    const { data: rows, error } = await db.from("counselling_slots").upsert(
      planned.slice(at, at + 500).map((t) => ({
        service_id: data.serviceId, starts_at: t.startsAt, ends_at: t.endsAt, capacity: 1,
        meeting_details: data.meetingDetails,
      })),
      { onConflict: "service_id,starts_at", ignoreDuplicates: true },
    ).select("id");
    if (error) {
      revalidatePath("/", "layout");
      return fail(added ? `Only ${added} times were added before an error. Run it again to add the rest.` : "The times couldn’t be added.");
    }
    added += rows.length;
  }
  revalidatePath("/", "layout");
  return { ok: true, message: `${added} ${added === 1 ? "time" : "times"} added.${skippedOff}`, values };
}

/** Removes a day's times that nobody has ever booked or tried to book. */
export async function removeUnbookedTimes(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = z.object({ serviceId: uuidField, day: z.string().refine(isDay) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "Invalid request." };
  const { serviceId, day } = parsed.data;
  const db = createAdminClient();
  const slots = await db.from("counselling_slots")
    .select("id, bookings:counselling_bookings(id)")
    .eq("service_id", serviceId)
    .gte("starts_at", dayStart(day).toISOString())
    .lt("starts_at", dayStart(addDays(day, 1)).toISOString());
  if (slots.error) return { ok: false, message: "Nothing was removed. Please try again." };
  const empty = slots.data.filter((s) => !s.bookings.length).map((s) => s.id);
  if (!empty.length) return { ok: false, message: "Every time on this day has a booking record, so none were removed." };
  // the database refuses to delete a time that gained a booking in the meantime
  const { error } = await db.from("counselling_slots").delete().in("id", empty);
  if (error) return { ok: false, message: "Someone was booking just now, so nothing was removed. Please try again." };
  revalidatePath("/", "layout");
  return { ok: true, message: `${empty.length} unbooked ${empty.length === 1 ? "time" : "times"} removed.` };
}
