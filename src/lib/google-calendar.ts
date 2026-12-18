import "server-only";
import { eventId, istDay, nextWeekday, offDayEvent, offDayEventId, periodEvent, periodEventId, weeklyEvent, weeklyEventId, slotEvent, type Interval } from "@/lib/calendar-core";
import { serviceAccountAssertion } from "@/lib/google-assertion";
import { publicEnv } from "@/lib/env";
import { isGoogleCalendarConfigured, serverEnv } from "@/lib/env.server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Two-way link with the counsellor's Google Calendar, through a service account
 * that the calendar is shared with. Booked slots are written to it, and its busy
 * times are read back. A Google failure never blocks a payment or booking change.
 */
const API = "https://www.googleapis.com/calendar/v3";

let cached: { token: string; expiresAt: number } | null = null;

async function accessToken() {
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;
  const { clientEmail, privateKey } = serverEnv.google;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: serviceAccountAssertion(clientEmail, privateKey),
    }),
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Google sign-in failed (${response.status})`);
  const body = (await response.json()) as { access_token: string; expires_in: number };
  cached = { token: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
  return cached.token;
}

async function call(path: string, method: string, body?: object) {
  return fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
}

const eventsPath = () => `/calendars/${encodeURIComponent(serverEnv.google.calendarId)}/events`;

/** Busy times between two moments. Returns null if Google can't be asked. */
export async function busyTimes(from: string, to: string): Promise<Interval[] | null> {
  if (!isGoogleCalendarConfigured()) return null;
  try {
    const id = serverEnv.google.calendarId;
    const response = await call("/freeBusy", "POST", { timeMin: from, timeMax: to, items: [{ id }] });
    if (!response.ok) throw new Error(`freeBusy returned ${response.status}`);
    const calendar = (await response.json()).calendars?.[id];
    if (!calendar || calendar.errors?.length) {
      throw new Error(`calendar not readable: ${calendar?.errors?.[0]?.reason ?? "missing"}`);
    }
    return calendar.busy as Interval[];
  } catch (error) {
    console.error("Google Calendar busy lookup failed:", error instanceof Error ? error.message : error);
    return null;
  }
}

/** Makes the slot's Google event match the database. Safe to repeat. */
async function writeSlot(slotId: string) {
  const { data: slot, error } = await createAdminClient()
    .from("counselling_slots")
    .select("id, starts_at, ends_at, status, service:counselling_services(title), bookings:counselling_bookings(status, student:profiles(full_name))")
    .eq("id", slotId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!slot) return;

  /* eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped nested join */
  const row = slot as any;
  const students: string[] = row.bookings
    .filter((b: { status: string }) => b.status === "confirmed")
    .map((b: { student: { full_name: string } | null }) => b.student?.full_name || "Student");
  const path = `${eventsPath()}/${eventId(row.id)}`;

  if (row.status !== "open" || !students.length) {
    const removed = await call(path, "DELETE");
    // 404 and 410 both mean there is nothing left to remove
    if (!removed.ok && removed.status !== 404 && removed.status !== 410) {
      throw new Error(`delete returned ${removed.status}`);
    }
    return;
  }

  const event = slotEvent(
    { id: row.id, startsAt: row.starts_at, endsAt: row.ends_at, title: row.service.title },
    students,
    `${publicEnv.siteUrl}/admin/calendar?month=${istDay(row.starts_at).slice(0, 7)}&day=${istDay(row.starts_at)}`,
  );
  let saved = await call(path, "PUT", event);
  if (saved.status === 404) {
    saved = await call(eventsPath(), "POST", event);
    // created by a parallel request in the meantime
    if (saved.status === 409) saved = await call(path, "PUT", event);
  }
  if (!saved.ok) throw new Error(`save returned ${saved.status}`);
}

export async function syncSlots(slotIds: string[]) {
  let failed = 0;
  if (!isGoogleCalendarConfigured()) return { failed };
  for (const id of new Set(slotIds)) {
    try {
      await writeSlot(id);
    } catch (error) {
      failed += 1;
      console.error("Google Calendar sync failed for slot", id, error instanceof Error ? error.message : error);
    }
  }
  return { failed };
}

/** Finds the slot behind a payment, if it was for counselling, and syncs it. */
export async function syncPaymentSlot(column: "razorpay_order_id" | "razorpay_payment_id", value: string) {
  if (!isGoogleCalendarConfigured()) return;
  const { data } = await createAdminClient()
    .from("payments").select("booking:counselling_bookings(slot_id)").eq(column, value).maybeSingle();
  const slotId = (data?.booking as unknown as { slot_id: string } | null)?.slot_id;
  if (slotId) await syncSlots([slotId]);
}

/**
 * True when the counsellor's calendar is busy during a slot nobody has booked
 * yet. A booked slot is busy because of its own event, so it is not checked.
 */
export async function slotClashesWithCalendar(slotId: string) {
  if (!isGoogleCalendarConfigured()) return false;
  const db = createAdminClient();
  const [slot, booked] = await Promise.all([
    db.from("counselling_slots").select("starts_at, ends_at").eq("id", slotId).maybeSingle(),
    db.from("counselling_bookings").select("id", { count: "exact", head: true }).eq("slot_id", slotId).eq("status", "confirmed"),
  ]);
  if (!slot.data || booked.error || booked.count) return false;
  const busy = await busyTimes(slot.data.starts_at, slot.data.ends_at);
  return Boolean(busy?.length);
}

/** Makes the closed date's all-day event match the database: present while the day is off, gone once it is reopened. */
async function writeOffDay(day: string) {
  const { data, error } = await createAdminClient().from("closed_days").select("day, note").eq("day", day).maybeSingle();
  if (error) throw new Error(error.message);
  const path = `${eventsPath()}/${offDayEventId(day)}`;

  if (!data) {
    const removed = await call(path, "DELETE");
    if (!removed.ok && removed.status !== 404 && removed.status !== 410) throw new Error(`delete returned ${removed.status}`);
    return;
  }
  const event = offDayEvent(day, data.note ?? "", `${publicEnv.siteUrl}/admin/calendar?month=${day.slice(0, 7)}&day=${day}`);
  let saved = await call(path, "PUT", event);
  if (saved.status === 404) {
    saved = await call(eventsPath(), "POST", event);
    if (saved.status === 409) saved = await call(path, "PUT", event);
  }
  if (!saved.ok) throw new Error(`save returned ${saved.status}`);
}

export async function syncOffDays(days: string[]) {
  let failed = 0;
  if (!isGoogleCalendarConfigured()) return { failed };
  for (const day of new Set(days)) {
    try {
      await writeOffDay(day);
    } catch (error) {
      failed += 1;
      console.error("Google Calendar sync failed for off day", day, error instanceof Error ? error.message : error);
    }
  }
  return { failed };
}

/** Makes an unavailable period's Google event match the database. */
async function writePeriod(id: string) {
  const { data, error } = await createAdminClient().from("closed_periods").select("id, starts_at, ends_at, note").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  const path = `${eventsPath()}/${periodEventId(id)}`;

  if (!data) {
    const removed = await call(path, "DELETE");
    if (!removed.ok && removed.status !== 404 && removed.status !== 410) throw new Error(`delete returned ${removed.status}`);
    return;
  }
  const day = istDay(data.starts_at);
  const event = periodEvent({ id, startsAt: data.starts_at, endsAt: data.ends_at, note: data.note ?? "" }, `${publicEnv.siteUrl}/admin/calendar?month=${day.slice(0, 7)}&day=${day}`);
  let saved = await call(path, "PUT", event);
  if (saved.status === 404) {
    saved = await call(eventsPath(), "POST", event);
    if (saved.status === 409) saved = await call(path, "PUT", event);
  }
  if (!saved.ok) throw new Error(`save returned ${saved.status}`);
}

export async function syncPeriods(ids: string[]) {
  let failed = 0;
  if (!isGoogleCalendarConfigured()) return { failed };
  for (const id of new Set(ids)) {
    try {
      await writePeriod(id);
    } catch (error) {
      failed += 1;
      console.error("Google Calendar sync failed for unavailable period", id, error instanceof Error ? error.message : error);
    }
  }
  return { failed };
}

/** Makes a weekly rule's repeating Google event match the database. */
async function writeWeekly(id: string) {
  const { data, error } = await createAdminClient().from("weekly_closures").select("id, weekday, from_time, to_time, note").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  const path = `${eventsPath()}/${weeklyEventId(id)}`;
  if (!data) {
    const removed = await call(path, "DELETE");
    if (!removed.ok && removed.status !== 404 && removed.status !== 410) throw new Error(`delete returned ${removed.status}`);
    return;
  }
  const hhmm = (t: string) => (t.startsWith("24") ? "24:00" : t.slice(0, 5));
  const firstDay = nextWeekday(istDay(new Date()), data.weekday);
  const event = weeklyEvent(
    { id, weekday: data.weekday, from: hhmm(data.from_time), to: hhmm(data.to_time), note: data.note ?? "" },
    firstDay,
    `${publicEnv.siteUrl}/admin/calendar`,
  );
  let saved = await call(path, "PUT", event);
  if (saved.status === 404) {
    saved = await call(eventsPath(), "POST", event);
    if (saved.status === 409) saved = await call(path, "PUT", event);
  }
  if (!saved.ok) throw new Error(`save returned ${saved.status}`);
}

export async function syncWeekly(ids: string[]) {
  let failed = 0;
  if (!isGoogleCalendarConfigured()) return { failed };
  for (const id of new Set(ids)) {
    try {
      await writeWeekly(id);
    } catch (error) {
      failed += 1;
      console.error("Google Calendar sync failed for weekly rule", id, error instanceof Error ? error.message : error);
    }
  }
  return { failed };
}
