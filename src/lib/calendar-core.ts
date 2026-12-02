/** Pure date and Google Calendar helpers. No secrets or network calls. */
import { createSign } from "node:crypto";
import { WEEKDAYS } from "./weekdays";

// ── Calendar days (Indian Standard Time) ────────────────────

/** The IST calendar day, as YYYY-MM-DD, on which a moment falls. */
export const istDay = (at: string | Date) =>
  new Date(new Date(at).getTime() + 330 * 60_000).toISOString().slice(0, 10);

export const dayStart = (day: string) => new Date(`${day}T00:00:00+05:30`);

export const isDay = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

export const addDays = (day: string, count: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);

export const isMonth = (value: string) => /^20\d{2}-(0[1-9]|1[0-2])$/.test(value);

export function shiftMonth(month: string, by: number) {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
}

/** Every day from `from` to `to` inclusive, or null if the range is unusable. */
export function dayRange(from: string, to: string, limit = 92) {
  if (!isDay(from) || !isDay(to) || to < from) return null;
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (days.length === limit) return null;
    days.push(day);
  }
  return days;
}

/** A Monday-first month grid. Cells outside the month are null. */
export function monthGrid(month: string) {
  const first = `${month}-01`;
  const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const cells: (string | null)[] = Array(lead).fill(null);
  for (let day = first; day.startsWith(month); day = addDays(day, 1)) cells.push(day);
  while (cells.length % 7) cells.push(null);
  return cells;
}

export type Interval = { start: string; end: string };

export const overlaps = (a: Interval, b: Interval) =>
  Date.parse(a.start) < Date.parse(b.end) && Date.parse(b.start) < Date.parse(a.end);

// ── Google Calendar ─────────────────────────────────────────

/** One event per slot. Google IDs allow a-v and 0-9, so a UUID's hex digits fit. */
export const eventId = (slotId: string) => `kites${slotId.replace(/-/g, "").toLowerCase()}`;

/** One all-day event per closed date. The id differs from every slot's id. */
export const offDayEventId = (day: string) => `kitesoff${day.replace(/-/g, "")}`;

/** What the counsellor sees on a closed date: a red all-day banner that says why nothing is bookable. */
export function offDayEvent(day: string, note: string, adminUrl: string) {
  const reason = note.trim();
  return {
    id: offDayEventId(day),
    status: "confirmed",
    summary: `🚫 KITES closed${reason ? `: ${reason}` : " (day off)"}`.slice(0, 120),
    description: [
      "No counselling sessions can be booked on this day.",
      reason && `Note: ${reason}`,
      `To open this day again, go to Admin > Calendar on the website:\n${adminUrl}`,
    ].filter(Boolean).join("\n\n"),
    start: { date: day },
    end: { date: addDays(day, 1) },
    colorId: "11", // tomato red, so a closed day stands out from booked sessions
    transparency: "opaque",
  };
}

/** One timed event per closed period. */
export const periodEventId = (id: string) => `kitesbreak${id.replace(/-/g, "").toLowerCase()}`;

/** A red timed banner for the hours the counsellor is unavailable on an otherwise open day. */
export function periodEvent(period: { id: string; startsAt: string; endsAt: string; note: string }, adminUrl: string) {
  const reason = period.note.trim();
  return {
    id: periodEventId(period.id),
    status: "confirmed",
    summary: `🚫 KITES unavailable${reason ? `: ${reason}` : ""}`.slice(0, 120),
    description: [
      "No counselling sessions can be booked during these hours.",
      reason && `Note: ${reason}`,
      `To open these hours again, go to Admin > Calendar on the website:\n${adminUrl}`,
    ].filter(Boolean).join("\n\n"),
    start: { dateTime: period.startsAt },
    end: { dateTime: period.endsAt },
    colorId: "11",
    transparency: "opaque",
  };
}

/** True when a session falls on an off day or inside an unavailable period. */
export function isClosed(
  slot: { startsAt: string; endsAt: string },
  closedDays: string[],
  periods: { startsAt: string; endsAt: string }[],
  weekly: WeeklyRule[] = [],
) {
  const first = istDay(slot.startsAt);
  const last = istDay(new Date(new Date(slot.endsAt).getTime() - 1000));
  if (closedDays.some((day) => day >= first && day <= last)) return true;
  if (periods.some((p) => new Date(p.startsAt) < new Date(slot.endsAt) && new Date(p.endsAt) > new Date(slot.startsAt))) return true;
  if (!weekly.length) return false;
  // same rule as the database: compared on the start day, a session past midnight runs to 24:00
  const weekday = istWeekday(first);
  const from = istClock(slot.startsAt);
  const to = istDay(slot.endsAt) > first ? "24:00" : istClock(slot.endsAt);
  return weekly.some((w) => w.weekday === weekday && from < w.to && to > w.from);
}

/** Repeating unavailability. weekday: 1 = Monday … 7 = Sunday; times are "HH:MM" in Indian time, 24:00 allowed. */
/** How many times a student may move one session themselves. After that, they contact KITES. */
export const STUDENT_MOVE_LIMIT = 2;

export type WeeklyRule = { weekday: number; from: string; to: string };

export { WEEKDAYS };

/** 1 = Monday … 7 = Sunday, for a calendar day. */
export const istWeekday = (day: string) => ((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;

/** "HH:MM" in Indian time. */
export const istClock = (at: string | Date) =>
  new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(new Date(at));

/** The first date on or after `from` that falls on the weekday. */
export function nextWeekday(from: string, weekday: number) {
  const gap = (weekday - istWeekday(from) + 7) % 7;
  return addDays(from, gap);
}

/** One repeating event per weekly rule. The id differs from slot, off-day and period ids. */
export const weeklyEventId = (id: string) => `kitesrepeat${id.replace(/-/g, "").toLowerCase()}`;

const RRULE_DAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

/** A red weekly banner: all day for a whole-day rule, otherwise the hours. */
export function weeklyEvent(rule: { id: string; weekday: number; from: string; to: string; note: string }, firstDay: string, adminUrl: string) {
  const reason = rule.note.trim();
  const wholeDay = rule.from === "00:00" && rule.to === "24:00";
  const timeAt = (clock: string) => (clock === "24:00" ? `${addDays(firstDay, 1)}T00:00:00` : `${firstDay}T${clock}:00`);
  return {
    id: weeklyEventId(rule.id),
    status: "confirmed",
    summary: `🚫 KITES ${wholeDay ? "closed" : "unavailable"} every ${WEEKDAYS[rule.weekday - 1]}${reason ? `: ${reason}` : ""}`.slice(0, 120),
    description: [
      `No counselling sessions can be booked ${wholeDay ? "on this day" : "during these hours"}, every week.`,
      reason && `Note: ${reason}`,
      `To change this, go to Admin > Calendar on the website:\n${adminUrl}`,
    ].filter(Boolean).join("\n\n"),
    start: wholeDay ? { date: firstDay } : { dateTime: timeAt(rule.from), timeZone: "Asia/Kolkata" },
    end: wholeDay ? { date: addDays(firstDay, 1) } : { dateTime: timeAt(rule.to), timeZone: "Asia/Kolkata" },
    recurrence: [`RRULE:FREQ=WEEKLY;BYDAY=${RRULE_DAYS[rule.weekday - 1]}`],
    colorId: "11",
    transparency: "opaque",
  };
}

/** A WhatsApp chat with a student, with a polite message ready to send. Null if the number is unusable. */
export function studentWhatsApp(phone: string, message: string) {
  let digits = phone.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 10) digits = `91${digits}`;
  if (!/^\d{11,15}$/.test(digits)) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** The signed request a Google service account exchanges for an access token. */
export function serviceAccountAssertion(email: string, privateKey: string, now = Date.now()) {
  const issued = Math.floor(now / 1000);
  const body = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({
    iss: email,
    scope: "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.freebusy",
    aud: "https://oauth2.googleapis.com/token",
    iat: issued,
    exp: issued + 3600,
  })}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(privateKey, "base64url")}`;
}

/** Only names go to Google: no phone numbers, emails or student notes. */
export function slotEvent(
  slot: { id: string; startsAt: string; endsAt: string; title: string },
  students: string[],
  adminUrl: string,
) {
  return {
    id: eventId(slot.id),
    status: "confirmed",
    summary: `KITES: ${slot.title} (${students.length} booked)`,
    description: `${students.join("\n")}\n\nDetails: ${adminUrl}`,
    start: { dateTime: slot.startsAt },
    end: { dateTime: slot.endsAt },
  };
}
