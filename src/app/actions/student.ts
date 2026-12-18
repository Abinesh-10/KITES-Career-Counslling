"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { STUDENT_MOVE_LIMIT } from "@/lib/calendar-core";
import type { ActionState } from "@/lib/forms";
import { syncSlots } from "@/lib/google-calendar";
import { notifySessionMoved } from "@/lib/notify";
import { createAdminClient } from "@/lib/supabase/admin";

const ERRORS: Record<string, string> = {
  unavailable: "That time was just taken. Please choose another.",
  not_confirmed: "This session can’t be changed any more.",
  different_service: "Choose a time for the same kind of session.",
  already_booked: "You already have a session at that time.",
  full: "That time was just taken. Please choose another.",
};

// Server Actions are public HTTP endpoints: this one checks that the session belongs to the signed-in student.
export async function studentMoveSession(_: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireUser("/dashboard/bookings");
  const parsed = z.object({ bookingId: z.string().uuid(), slotId: z.string().uuid() }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "Choose a new day and time." };

  const db = createAdminClient();
  const [booking, settings] = await Promise.all([
    db.from("counselling_bookings")
      .select("id, user_id, status, student_reschedules, slot_id, slot:counselling_slots(starts_at, status)")
      .eq("id", parsed.data.bookingId).maybeSingle(),
    db.from("app_settings").select("student_reschedule_hours").single(),
  ]);
  const row = booking.data;
  if (!row || row.user_id !== viewer.id) return { ok: false, message: "Booking not found." };
  const slot = row.slot as unknown as { starts_at: string; status: string };
  const hours = settings.data?.student_reschedule_hours ?? 0;

  if (!hours) return { ok: false, message: "To change your time, please contact KITES." };
  if (row.status !== "confirmed" || slot.status !== "open") return { ok: false, message: "This session can’t be changed any more." };
  if (new Date(slot.starts_at).getTime() - Date.now() < hours * 3_600_000) {
    return { ok: false, message: `Times can be changed up to ${hours} hours before the session. Please contact KITES.` };
  }
  if (row.student_reschedules >= STUDENT_MOVE_LIMIT) {
    return { ok: false, message: "You have already changed this session’s time. Please contact KITES to change it again." };
  }

  // count the move first, only if nobody else changed the count meanwhile, so two quick taps cannot get past the limit
  const used = row.student_reschedules as number;
  const counted = await db.from("counselling_bookings").update({ student_reschedules: used + 1 })
    .eq("id", row.id).eq("student_reschedules", used).select("id");
  if (counted.error || !counted.data?.length) return { ok: false, message: "Your session is already being changed. Please check My bookings." };
  const undo = () => db.from("counselling_bookings").update({ student_reschedules: used })
    .eq("id", row.id).eq("student_reschedules", used + 1);

  const { data, error } = await db.rpc("reschedule_booking", { p_booking_id: row.id, p_new_slot_id: parsed.data.slotId });
  if (error) { await undo(); return { ok: false, message: "Your session couldn’t be moved. Please try again." }; }
  if (data.result !== "ok") { await undo(); return { ok: false, message: ERRORS[data.result] ?? "Your session couldn’t be moved." }; }

  revalidatePath("/dashboard", "layout");
  revalidatePath("/admin", "layout");
  after(() => syncSlots([parsed.data.slotId, row.slot_id as string]));
  after(() => notifySessionMoved(row.id, slot.starts_at, "student"));
  return { ok: true, message: "Done. Your session has the new time, and KITES has been told." };
}
