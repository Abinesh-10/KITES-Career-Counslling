import "server-only";
import { isClosed, istDay, type WeeklyRule } from "@/lib/calendar-core";
import { isAdminDbConfigured } from "@/lib/env.server";
import { createAdminClient } from "@/lib/supabase/admin";

type Db = ReturnType<typeof createAdminClient>;

export type Period = { id: string; starts_at: string; ends_at: string; note: string };
export type Weekly = { id: string; weekday: number; from: string; to: string; note: string };

/**
 * Everything that makes the counsellor unavailable from now on: off days, unavailable hours and
 * weekly rules. A table that doesn't exist yet (before a database update) simply counts as empty.
 */
export async function getClosures(db: Db) {
  const now = new Date();
  const [days, periods, weekly] = await Promise.all([
    db.from("closed_days").select("day, note").gte("day", istDay(now)).order("day").limit(400),
    db.from("closed_periods").select("id, starts_at, ends_at, note").gte("ends_at", now.toISOString()).order("starts_at").limit(400),
    db.from("weekly_closures").select("id, weekday, from_time, to_time, note").order("weekday").order("from_time"),
  ]);
  const hhmm = (t: string) => (t.startsWith("24") ? "24:00" : t.slice(0, 5));
  const offDays = (days.error ? [] : days.data) as { day: string; note: string }[];
  const hours = (periods.error ? [] : periods.data) as Period[];
  const rules: Weekly[] = (weekly.error ? [] : weekly.data).map((w) => ({
    id: w.id as string, weekday: w.weekday as number, from: hhmm(w.from_time as string), to: hhmm(w.to_time as string), note: (w.note as string) ?? "",
  }));
  const weeklyRules: WeeklyRule[] = rules.map(({ weekday, from, to }) => ({ weekday, from, to }));
  const closed = (slot: { startsAt: string; endsAt: string }) =>
    isClosed(slot, offDays.map((d) => d.day), hours.map((p) => ({ startsAt: p.starts_at, endsAt: p.ends_at })), weeklyRules);
  return { offDays, hours, rules, closed };
}

export type LookAfter = {
  id: string; student: { id: string; full_name: string; email: string; phone: string };
  slot: { id: string; service_id: string; starts_at: string; ends_at: string; service: { title: string } };
};

/** Confirmed, upcoming sessions that now fall at a time the counsellor is unavailable. */
export async function getLookAfter(db: Db, closed: (slot: { startsAt: string; endsAt: string }) => boolean) {
  const { data, error } = await db.from("counselling_bookings")
    .select("id, student:profiles(id, full_name, email, phone), slot:counselling_slots!inner(id, service_id, starts_at, ends_at, status, service:counselling_services(title))")
    .eq("status", "confirmed").eq("slot.status", "open").gte("slot.ends_at", new Date().toISOString()).limit(500);
  if (error) return [];
  return (data as unknown as LookAfter[])
    .filter((b) => closed({ startsAt: b.slot.starts_at, endsAt: b.slot.ends_at }))
    .sort((a, b) => a.slot.starts_at.localeCompare(b.slot.starts_at));
}

/** Upcoming whole days KITES is closed (dates only, no private notes). Empty if they can’t be read. */
export async function getOffDays(): Promise<string[]> {
  if (!isAdminDbConfigured()) return [];
  try {
    const { data, error } = await createAdminClient().from("closed_days").select("day").gte("day", istDay(new Date())).order("day").limit(400);
    return error ? [] : data.map((d) => d.day as string);
  } catch {
    return [];
  }
}
