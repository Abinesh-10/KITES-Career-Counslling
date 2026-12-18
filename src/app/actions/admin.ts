"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { intField, rupeesField } from "@/lib/admin-input";
import { istLocalToIso } from "@/lib/format";
import { busyTimes, syncSlots } from "@/lib/google-calendar";
import { notifySessionCancelled, notifySessionMoved } from "@/lib/notify";
import { parseForm, uuidField, type ActionState } from "@/lib/forms";
import { createAdminClient } from "@/lib/supabase/admin";

// Server Actions are public HTTP endpoints: every export starts with requireAdmin().

const done = (message: string): ActionState => {
  revalidatePath("/", "layout");
  return { ok: true, message };
};
const fail = (message: string, values?: Record<string, string>): ActionState => ({ ok: false, message, values });

// ── Students ────────────────────────────────────────────────

const purchaseSchema = z.object({
  purchaseId: uuidField,
  intent: z.enum(["add_view", "reset_reopens", "allow_repurchase", "block_repurchase", "revoke", "restore"]),
});

export async function managePurchase(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = purchaseSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail("Invalid request.");
  const { purchaseId, intent } = parsed.data;
  const db = createAdminClient();

  if (intent === "reset_reopens") {
    const { error } = await db.from("viewing_sessions")
      .update({ start_count: 0 }).eq("purchase_id", purchaseId).eq("status", "active");
    return error ? fail("The limit couldn’t be reset.") : done("The reopening limit has been reset.");
  }

  let changes: Record<string, unknown>;
  if (intent === "add_view") {
    const current = await db.from("purchases").select("views_allowed").eq("id", purchaseId).maybeSingle();
    if (!current.data) return fail("Purchase not found.");
    changes = { views_allowed: current.data.views_allowed + 1 };
  } else if (intent === "allow_repurchase" || intent === "block_repurchase") {
    changes = { repurchase_enabled: intent === "allow_repurchase" };
  } else {
    changes = { status: intent === "revoke" ? "revoked" : "active" };
  }

  const { error } = await db.from("purchases").update(changes).eq("id", purchaseId);
  if (error) return fail("That change conflicts with another purchase of the same video.");
  return done("Purchase updated.");
}

// ── Counselling services and slots ──────────────────────────

const serviceSchema = z.object({
  id: z.string().optional(),
  type: z.enum(["individual", "group"]),
  category: z.enum(["counselling", "assessment"]),
  title: z.string().trim().min(3, "Use at least 3 characters.").max(160),
  description: z.string().trim().min(10, "Describe what the session covers.").max(5000),
  price: rupeesField,
  duration: intField(10, 480),
  capacity: z.string().optional(),
  isActive: z.string().optional(),
});

export async function saveService(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { data, values, failure } = parseForm(serviceSchema, form);
  if (failure) return failure;

  let capacity = 1;
  if (data.type === "group") {
    const parsed = intField(2, 1000).safeParse(data.capacity ?? "");
    if (!parsed.success) {
      return { ok: false, message: "Please check the highlighted fields.", errors: { capacity: "Group sessions need 2 to 1000 seats." }, values };
    }
    capacity = parsed.data;
  }

  const fields = {
    category: data.category, title: data.title, description: data.description, price_paise: data.price,
    duration_minutes: data.duration, default_capacity: capacity, is_active: data.isActive === "on",
  };
  const db = createAdminClient();

  if (data.id) {
    if (!uuidField.safeParse(data.id).success) return fail("Invalid service.");
    // the session type is fixed once created, because existing slots depend on it
    const { error } = await db.from("counselling_services").update(fields).eq("id", data.id).eq("type", data.type);
    return error ? fail("The service couldn’t be saved.", values) : { ...done("Service saved."), values };
  }

  const { data: created, error } = await db
    .from("counselling_services").insert({ ...fields, type: data.type }).select("id").single();
  if (error) return fail("The service couldn’t be created.", values);
  redirect(`/admin/counselling/${created.id}`);
}

const slotSchema = z.object({
  serviceId: uuidField,
  startsAt: z.string().min(1, "Choose a date and time."),
  capacity: z.string().optional(),
  meetingDetails: z.string().trim().max(2000),
});

export async function createSlot(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { data, values, failure } = parseForm(slotSchema, form);
  if (failure) return failure;

  const startsAt = istLocalToIso(data.startsAt);
  if (!startsAt || new Date(startsAt) <= new Date()) {
    return { ok: false, message: "Please check the highlighted fields.", errors: { startsAt: "Choose a time in the future." }, values };
  }

  const db = createAdminClient();
  const { data: service } = await db
    .from("counselling_services").select("type, duration_minutes, default_capacity").eq("id", data.serviceId).maybeSingle();
  if (!service) return fail("Service not found.");

  let capacity = service.default_capacity;
  if (service.type === "group" && data.capacity) {
    const parsed = intField(2, 1000).safeParse(data.capacity);
    if (!parsed.success) return { ok: false, errors: { capacity: "Enter 2 to 1000 seats." }, message: "Please check the highlighted fields.", values };
    capacity = parsed.data;
  }

  const endsAt = new Date(new Date(startsAt).getTime() + service.duration_minutes * 60_000).toISOString();
  const clash = await db.from("counselling_slots").select("id", { count: "exact", head: true })
    .eq("service_id", data.serviceId).eq("status", "open").lt("starts_at", endsAt).gt("ends_at", startsAt);
  if (clash.error) return fail("The slot couldn’t be added.", values);
  if (clash.count) return fail("This overlaps another open slot for the same service.", values);

  // null means Google isn't connected or couldn't be reached
  if ((await busyTimes(startsAt, endsAt))?.length) {
    return fail("Google Calendar shows this time as busy. Choose another time or update the calendar.", values);
  }

  const { error } = await db.from("counselling_slots").insert({
    service_id: data.serviceId, starts_at: startsAt, ends_at: endsAt, capacity, meeting_details: data.meetingDetails,
  });
  if (error) {
    if (error.message.includes("day_off")) {
      return fail("That date is marked as an off day. Reopen it in the Calendar first.", values);
    }
    return fail(error.code === "23505" ? "A slot already exists at this time." : "The slot couldn’t be added.", values);
  }
  return done("Slot added.");
}

export async function updateSlot(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { data, values, failure } = parseForm(
    z.object({ slotId: uuidField, capacity: intField(1, 1000), meetingDetails: z.string().trim().max(2000) }),
    form,
  );
  if (failure) return failure;
  const { error } = await createAdminClient()
    .from("counselling_slots")
    .update({ capacity: data.capacity, meeting_details: data.meetingDetails })
    .eq("id", data.slotId);
  if (error) {
    return fail(
      error.message.includes("capacity_below_bookings")
        ? "Capacity can’t be lower than the seats already taken."
        : error.message.includes("individual_slot_has_one_seat")
          ? "A one-to-one slot has exactly one seat."
          : "The slot couldn’t be updated.",
      values,
    );
  }
  return { ...done("Slot updated."), values };
}

export async function cancelSlot(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const slotId = uuidField.safeParse(form.get("slotId"));
  if (!slotId.success) return fail("Invalid slot.");
  const { error } = await createAdminClient()
    .from("counselling_slots").update({ status: "cancelled" }).eq("id", slotId.data);
  if (error) return fail("The slot couldn’t be cancelled.");
  after(() => syncSlots([slotId.data]));
  return done("Slot cancelled. Reschedule or refund anyone who had a confirmed booking.");
}

// ── Bookings ────────────────────────────────────────────────

export async function cancelBooking(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const bookingId = uuidField.safeParse(form.get("bookingId"));
  if (!bookingId.success) return fail("Invalid booking.");
  const db = createAdminClient();
  // a confirmed session was paid for; a held one was never paid, so nobody needs telling or refunding
  const before = await db.from("counselling_bookings").select("status").eq("id", bookingId.data).maybeSingle();
  const wasConfirmed = before.data?.status === "confirmed";
  const { data, error } = await db
    .from("counselling_bookings")
    .update({ status: "cancelled", cancelled_at: new Date().toISOString(), hold_expires_at: null })
    .eq("id", bookingId.data).in("status", ["confirmed", "held"]).select("slot_id");
  if (error || !data.length) return fail("This booking can’t be cancelled.");
  let refundDue = false;
  if (wasConfirmed) {
    const refund = await db.from("payments")
      .update({ status: "needs_refund", failure_reason: "Session cancelled by KITES" })
      .eq("booking_id", bookingId.data).eq("status", "paid").select("id");
    refundDue = Boolean(refund.data?.length);
  }
  after(() => syncSlots(data.map((b) => b.slot_id)));
  if (wasConfirmed) after(() => notifySessionCancelled(bookingId.data));
  return done(refundDue
    ? "Booking cancelled. It is listed under Revenue, Refund due."
    : "Booking cancelled.");
}

const RESCHEDULE_ERRORS: Record<string, string> = {
  unavailable: "That slot is no longer open.",
  not_confirmed: "Only confirmed bookings can be moved.",
  different_service: "Choose a slot of the same service.",
  already_booked: "The student already has a booking in that slot.",
  full: "That slot is full.",
};

export async function rescheduleBooking(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = z.object({ bookingId: uuidField, startsAt: z.string() }).safeParse(Object.fromEntries(form));
  const startsAt = parsed.success ? istLocalToIso(parsed.data.startsAt) : null;
  if (!parsed.success || !startsAt) return fail("Choose a new date and time.");
  const db = createAdminClient();
  const before = await db.from("counselling_bookings")
    .select("slot_id, slot:counselling_slots(service_id, starts_at)").eq("id", parsed.data.bookingId).maybeSingle();
  if (!before.data) return fail("Booking not found.");
  const serviceId = (before.data.slot as unknown as { service_id: string }).service_id;
  const target = await db.from("counselling_slots")
    .select("id").eq("service_id", serviceId).eq("starts_at", startsAt).eq("status", "open").maybeSingle();
  if (target.error) return fail("The booking couldn’t be moved.");
  if (!target.data) return fail("There is no open time for this service at that moment. Open it first in Services and timings.");
  const slotId = target.data.id as string;
  const { data, error } = await db.rpc("reschedule_booking", {
    p_booking_id: parsed.data.bookingId, p_new_slot_id: slotId,
  });
  if (error) return fail("The booking couldn’t be moved.");
  if (data.result !== "ok") return fail(RESCHEDULE_ERRORS[data.result] ?? "The booking couldn’t be moved.");
  const oldSlotId = before.data.slot_id as string;
  after(() => syncSlots([slotId, oldSlotId]));
  const previousStart = (before.data.slot as unknown as { starts_at: string }).starts_at;
  after(() => notifySessionMoved(parsed.data.bookingId, previousStart, "kites"));
  return done("Booking rescheduled. Let the student know the new time.");
}

// ── Settings ────────────────────────────────────────────────

export async function saveSettings(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { data, values, failure } = parseForm(
    z.object({ threshold: intField(50, 100), maxStarts: intField(3, 500), holdMinutes: intField(5, 60), studentHours: intField(0, 720) }),
    form,
  );
  if (failure) return failure;
  const { error } = await createAdminClient().from("app_settings").update({
    completion_threshold: data.threshold / 100,
    max_starts_per_session: data.maxStarts,
    hold_minutes: data.holdMinutes,
    student_reschedule_hours: data.studentHours,
  }).eq("id", true);
  return error ? fail("Settings couldn’t be saved.", values) : { ...done("Settings saved."), values };
}
