/** Counselling times: two batches a day, hour by hour, in Indian Standard Time. */
import { dayStart, istDay } from "./calendar-core";

export const DAY_START_HOUR = 8;
export const DAY_END_HOUR = 20;
export const SESSION_MINUTES = 15;

export const BATCHES = [
  { id: "morning", label: "Morning", range: "8 am to 12 noon", until: 12 },
  { id: "evening", label: "Afternoon & evening", range: "12 noon to 8 pm", until: 24 },
] as const;
export type BatchId = (typeof BATCHES)[number]["id"];

export const istHour = (iso: string) => new Date(Date.parse(iso) + 330 * 60_000).getUTCHours();

export const batchOf = (iso: string): BatchId => (istHour(iso) < BATCHES[0].until ? "morning" : "evening");

/** "8 am", "12 noon", "8 pm" */
export const hourName = (hour: number) =>
  hour === 12 ? "12 noon" : `${hour % 12 || 12} ${hour < 12 || hour === 24 ? "am" : "pm"}`;

/** Slots arranged as day, then batch, then hour, keeping their order. */
export function groupTimes<T extends { startsAt: string }>(slots: T[]) {
  const days = new Map<string, Record<BatchId, Map<number, T[]>>>();
  for (const slot of [...slots].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))) {
    const day = istDay(slot.startsAt);
    let batches = days.get(day);
    if (!batches) days.set(day, (batches = { morning: new Map(), evening: new Map() }));
    const hours = batches[batchOf(slot.startsAt)];
    const hour = istHour(slot.startsAt);
    hours.set(hour, [...(hours.get(hour) ?? []), slot]);
  }
  return days;
}

/**
 * Back-to-back session times for each day between two whole hours. Times that
 * have passed, or that overlap anything in `taken`, are left out.
 */
export function planTimes(options: {
  days: string[]; fromHour: number; toHour: number; minutes: number;
  taken?: { start: string; end: string }[]; now?: number;
}) {
  const { days, fromHour, toHour, minutes, taken = [], now = Date.now() } = options;
  const busy = taken.map((t) => [Date.parse(t.start), Date.parse(t.end)] as const);
  const planned: { startsAt: string; endsAt: string }[] = [];
  for (const day of days) {
    const midnight = dayStart(day).getTime();
    const close = midnight + toHour * 3_600_000;
    for (let start = midnight + fromHour * 3_600_000; start + minutes * 60_000 <= close; start += minutes * 60_000) {
      const end = start + minutes * 60_000;
      if (start <= now || busy.some(([from, to]) => start < to && from < end)) continue;
      planned.push({ startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString() });
    }
  }
  return planned;
}
