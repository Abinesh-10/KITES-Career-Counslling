import "server-only";
import { toVideo, VIDEO_COLUMNS, type VideoSummary } from "@/lib/data/catalog";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Every query here runs as the student, so Row Level Security limits it to their
// own rows. The explicit user_id filters keep admins' dashboards personal too.

export type OwnedVideo = {
  purchaseId: string;
  video: VideoSummary;
  viewsAllowed: number;
  viewsUsed: number;
  /** progress of the unfinished viewing, if there is one */
  progress: { watchedPercent: number; positionSeconds: number } | null;
};

export async function getLibrary(userId: string): Promise<OwnedVideo[]> {
  const supabase = await createClient();
  const [purchases, sessions] = await Promise.all([
    supabase
      .from("purchases")
      .select(`id, views_allowed, views_used, video:videos!inner(${VIDEO_COLUMNS})`)
      .eq("user_id", userId)
      .eq("status", "active")
      .order("created_at", { ascending: false }),
    supabase
      .from("viewing_sessions")
      .select("purchase_id, position_seconds, covered_seconds, duration_seconds")
      .eq("user_id", userId)
      .eq("status", "active"),
  ]);
  if (purchases.error || sessions.error) throw new Error("Could not load your videos.");

  return purchases.data.map((row) => {
    const session = sessions.data.find((s) => s.purchase_id === row.id);
    return {
      purchaseId: row.id,
      video: toVideo(row.video),
      viewsAllowed: row.views_allowed,
      viewsUsed: row.views_used,
      progress: session
        ? {
            watchedPercent: Math.min(100, Math.round((session.covered_seconds / session.duration_seconds) * 100)),
            positionSeconds: Number(session.position_seconds),
          }
        : null,
    };
  });
}

export type PaymentRecord = {
  id: string; description: string; kind: "video" | "counselling"; amountPaise: number;
  status: string; orderId: string; paymentId: string | null; createdAt: string; paidAt: string | null;
};

export async function getPayments(userId: string): Promise<PaymentRecord[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("payments")
    .select("id, description, kind, amount_paise, status, razorpay_order_id, razorpay_payment_id, created_at, paid_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw new Error("Could not load your payments.");
  return data.map((p) => ({
    id: p.id, description: p.description, kind: p.kind, amountPaise: p.amount_paise, status: p.status,
    orderId: p.razorpay_order_id, paymentId: p.razorpay_payment_id, createdAt: p.created_at, paidAt: p.paid_at,
  }));
}

export type BookingRecord = {
  id: string; status: string; title: string; type: "individual" | "group";
  startsAt: string; endsAt: string; slotCancelled: boolean; note: string; meetingDetails: string;
  slotId: string; serviceId: string;
};

export async function getBookings(userId: string): Promise<BookingRecord[]> {
  const supabase = await createClient();
  const [bookings, details] = await Promise.all([
    supabase
      .from("counselling_bookings")
      .select("id, status, hold_expires_at, student_note, slot:counselling_slots!inner(id, service_id, starts_at, ends_at, status, service:counselling_services!inner(title, type))")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    supabase.rpc("my_meeting_details"),
  ]);
  if (bookings.error || details.error) throw new Error("Could not load your bookings.");
  const meeting = new Map(
    ((details.data ?? []) as { booking_id: string; meeting_details: string }[]).map((d) => [d.booking_id, d.meeting_details]),
  );
  const now = Date.now();

  return bookings.data.map((b) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped nested join
    const slot = b.slot as any;
    const lapsed = b.status === "held" && (!b.hold_expires_at || new Date(b.hold_expires_at).getTime() <= now);
    return {
      id: b.id,
      status: lapsed ? "expired" : b.status,
      title: slot.service.title,
      type: slot.service.type,
      startsAt: slot.starts_at,
      endsAt: slot.ends_at,
      slotCancelled: slot.status === "cancelled",
      note: b.student_note,
      meetingDetails: meeting.get(b.id) ?? "",
      slotId: slot.id,
      serviceId: slot.service_id,
    };
  });
}

export type TimeRequestRecord = {
  id: string; status: "pending" | "approved" | "declined"; startsAt: string; note: string; reply: string;
  serviceId: string; title: string; pricePaise: number; durationMinutes: number; slotId: string | null;
  /** approved, and its time is still held for this student to pay for */
  payable: boolean;
  /** when the hold on an approved time ends */
  holdUntil: string | null;
};

/**
 * The student's requests for unlisted times that still need their attention: waiting, recently declined,
 * or approved and not yet paid. Read by the server for this student only (the table has no browser access).
 */
export async function getTimeRequests(userId: string): Promise<TimeRequestRecord[]> {
  const db = createAdminClient();
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const { data, error } = await db.from("time_requests")
    .select("id, status, starts_at, student_note, admin_reply, service_id, slot_id, service:counselling_services!inner(title, price_paise, duration_minutes)")
    // a waiting request is always shown, so the student can cancel it, however old it is
    .eq("user_id", userId).in("status", ["pending", "approved", "declined"]).or(`status.eq.pending,created_at.gte.${since}`)
    .order("created_at", { ascending: false }).limit(20);
  // before the time_requests migration is applied, the page just carries on without them
  if (error) { console.error("getTimeRequests failed", error.message); return []; }

  const slotIds = data.filter((r) => r.slot_id).map((r) => r.slot_id as string);
  const booked = new Map<string, { status: string; holdUntil: string | null }>();
  if (slotIds.length) {
    const { data: rows, error: bookingError } = await db.from("counselling_bookings")
      .select("slot_id, status, hold_expires_at").eq("user_id", userId).in("slot_id", slotIds).in("status", ["held", "confirmed"]);
    if (bookingError) throw new Error("Could not load your requests.");
    for (const row of rows) booked.set(row.slot_id, { status: row.status, holdUntil: row.hold_expires_at });
  }
  return data
    // once paid, it is an ordinary booking; if KITES cancelled it or the hold ran out, it is no longer this student's to pay for
    .filter((r) => {
      if (r.status !== "approved") return true;
      const mine = booked.get(r.slot_id as string);
      return mine?.status === "held" && Boolean(mine.holdUntil) && Date.parse(mine.holdUntil as string) > Date.now();
    })
    .map((r) => {
      const service = r.service as unknown as { title: string; price_paise: number; duration_minutes: number };
      return {
        id: r.id, status: r.status as TimeRequestRecord["status"], startsAt: r.starts_at, note: r.student_note, reply: r.admin_reply,
        serviceId: r.service_id, title: service.title, pricePaise: service.price_paise, durationMinutes: service.duration_minutes,
        slotId: r.slot_id, payable: r.status === "approved" && new Date(r.starts_at).getTime() > Date.now(),
        holdUntil: booked.get(r.slot_id as string)?.holdUntil ?? null,
      };
    });
}
