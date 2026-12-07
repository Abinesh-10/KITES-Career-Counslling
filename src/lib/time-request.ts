import { addDays, istDay } from "./calendar-core";
import { istLocalToIso } from "./format";
import { DAY_END_HOUR, DAY_START_HOUR, hourName } from "./timings";

/** A student asking for a time that isn't listed. These rules are the same in the form and on the server. */
export const REQUEST_MIN_LEAD_HOURS = 12;
export const REQUEST_MAX_DAYS = 60;
export const REQUEST_MAX_PENDING = 3;

/** "8:00 am", "8:15 am" … for every quarter hour a session of this length can start at. */
export function requestTimes(durationMinutes: number) {
  const out: { value: string; label: string }[] = [];
  for (let minute = DAY_START_HOUR * 60; minute + durationMinutes <= DAY_END_HOUR * 60; minute += 15) {
    const h = Math.floor(minute / 60), m = minute % 60;
    out.push({ value: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`, label: m === 0 ? hourName(h) : `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}` });
  }
  return out;
}

/** The first and last day a request can be for (Indian dates). */
export const requestDays = (now = new Date()) => ({
  first: istDay(new Date(now.getTime() + REQUEST_MIN_LEAD_HOURS * 3_600_000)),
  last: addDays(istDay(now), REQUEST_MAX_DAYS),
});

export function checkRequestedTime(day: string, time: string, durationMinutes: number, now = new Date()):
  { ok: true; startsAt: string } | { ok: false; message: string } {
  const iso = istLocalToIso(`${day}T${time}`);
  if (!iso) return { ok: false, message: "Choose a date and a time." };
  if (!requestTimes(durationMinutes).some((t) => t.value === time)) {
    return { ok: false, message: `Sessions start between ${hourName(DAY_START_HOUR)} and ${hourName(DAY_END_HOUR)}, on the quarter hour.` };
  }
  const { first, last } = requestDays(now);
  if (Date.parse(iso) < now.getTime() + REQUEST_MIN_LEAD_HOURS * 3_600_000) {
    return { ok: false, message: `Please ask at least ${REQUEST_MIN_LEAD_HOURS} hours ahead.` };
  }
  if (day < first || day > last) return { ok: false, message: `Choose a day within the next ${REQUEST_MAX_DAYS} days.` };
  return { ok: true, startsAt: iso };
}

export type HeldOrBooked = {
  status: string; hold_expires_at: string | null;
  slot: { starts_at: string; ends_at: string; status: string } | { starts_at: string; ends_at: string; status: string }[] | null;
};

/** True if the student already has a confirmed session, or an unexpired hold, that overlaps this time. */
export function overlapsOwnBooking(bookings: HeldOrBooked[], startsAt: string, endsAt: string, now = Date.now()) {
  const start = Date.parse(startsAt), end = Date.parse(endsAt);
  return bookings.some((b) => {
    const slot = Array.isArray(b.slot) ? b.slot[0] : b.slot;
    const live = b.status === "confirmed" || (b.status === "held" && !!b.hold_expires_at && Date.parse(b.hold_expires_at) > now);
    return Boolean(slot && live && slot.status === "open" && Date.parse(slot.starts_at) < end && Date.parse(slot.ends_at) > start);
  });
}
