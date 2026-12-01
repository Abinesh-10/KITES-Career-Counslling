import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, studentRoute } from "@/lib/api";
import { slotClashesWithCalendar } from "@/lib/google-calendar";
import { openOrder } from "@/lib/data/checkout";
import { isAdminDbConfigured, isRazorpayConfigured } from "@/lib/env.server";
import { createAdminClient } from "@/lib/supabase/admin";

const REFUSALS: Record<string, string> = {
  unavailable: "That session is no longer available. Choose another time.",
  full: "That session has just filled up. Choose another time.",
  already_booked: "You’ve already booked this session. See your dashboard.",
  time_clash: "You already have a booking that overlaps this time.",
  too_many_holds: "You have two unpaid bookings waiting. Finish or close one, or try again in a few minutes.",
};

const schema = z.object({ slotId: z.uuid(), note: z.string().trim().max(1000).default("") });

export const POST = studentRoute(schema, async ({ slotId, note }, viewer) => {
  if (!isRazorpayConfigured() || !isAdminDbConfigured()) {
    return jsonError(503, "Online payment isn’t set up yet. Please try again later.", "not_configured");
  }
  if (await slotClashesWithCalendar(slotId)) return jsonError(409, REFUSALS.unavailable, "unavailable");
  // reserves the seat under a row lock before any money is requested
  const { data, error } = await createAdminClient().rpc("hold_booking", {
    p_user_id: viewer.id, p_slot_id: slotId, p_note: note,
  });
  if (error) throw new Error(error.message);
  if (data.result !== "held") return jsonError(409, REFUSALS[data.result] ?? "This session can’t be booked.", data.result);

  return NextResponse.json(
    await openOrder(viewer, {
      kind: "counselling", bookingId: data.booking_id, amountPaise: data.amount_paise, description: data.title,
    }),
  );
});
