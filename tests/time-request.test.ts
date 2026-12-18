import { describe, expect, it } from "vitest";
import { checkRequestedTime, earliestRequest, overlapsOwnBooking, requestDays, requestTimes, requestTimesOn } from "../src/lib/time-request";

// 10:00 am on Mon 7 Dec 2026, Indian time
const NOW = new Date("2026-12-07T10:00:00+05:30");

describe("asking for an unlisted time", () => {
  it("offers every quarter hour from 8 am, and stops when a session would run past 8 pm", () => {
    const times = requestTimes(15);
    expect(times[0]).toEqual({ value: "08:00", label: "8 am" });
    expect(times[1].label).toBe("8:15 am");
    expect(times.at(-1)).toEqual({ value: "19:45", label: "7:45 pm" });
    expect(requestTimes(60).at(-1)?.value).toBe("19:00");
  });

  it("accepts a sensible time and returns it as a moment", () => {
    const r = checkRequestedTime("2026-12-09", "11:15", 15, NOW);
    expect(r).toEqual({ ok: true, startsAt: "2026-12-09T05:45:00.000Z" });
  });

  it("needs at least twelve hours' notice", () => {
    expect(checkRequestedTime("2026-12-07", "19:00", 15, NOW).ok).toBe(false);
    expect(checkRequestedTime("2026-12-08", "09:00", 15, NOW).ok).toBe(true);
    // 12 hours from 10 am is 10 pm, after the last start of the day, so today is not offered
    expect(requestDays(NOW).first).toBe("2026-12-08");
    expect(earliestRequest(15, NOW)).toBe("2026-12-08T02:30:00.000Z"); // 8 am tomorrow
    expect(earliestRequest(15, new Date("2026-12-07T05:00:00+05:30"))).toBe("2026-12-07T11:30:00.000Z"); // 5 pm today
    expect(requestDays(new Date("2026-12-07T05:00:00+05:30")).first).toBe("2026-12-07");
    // closed days are skipped
    expect(earliestRequest(15, NOW, ["2026-12-08"])).toBe("2026-12-09T02:30:00.000Z");
    expect(requestTimesOn("2026-12-08", 15, NOW).find((t) => t.value === "08:00")?.tooSoon).toBe(false);
    expect(requestTimesOn("2026-12-07", 15, NOW).every((t) => t.tooSoon)).toBe(true);
  });

  it("refuses odd minutes, night hours, far dates and nonsense", () => {
    expect(checkRequestedTime("2026-12-09", "11:07", 15, NOW).ok).toBe(false);
    expect(checkRequestedTime("2026-12-09", "06:00", 15, NOW).ok).toBe(false);
    expect(checkRequestedTime("2026-12-09", "20:00", 15, NOW).ok).toBe(false);
    expect(checkRequestedTime("2027-06-01", "10:00", 15, NOW).ok).toBe(false);
    expect(checkRequestedTime("not a day", "10:00", 15, NOW).ok).toBe(false);
  });
});

describe("a time the student already has", () => {
  const slot = { starts_at: "2026-12-09T05:30:00.000Z", ends_at: "2026-12-09T05:45:00.000Z", status: "open" };
  const now = Date.parse("2026-12-07T10:00:00+05:30");
  const future = "2026-12-08T10:00:00.000Z";

  it("refuses a request that overlaps a confirmed session or a live hold", () => {
    expect(overlapsOwnBooking([{ status: "confirmed", hold_expires_at: null, slot }], slot.starts_at, slot.ends_at, now)).toBe(true);
    expect(overlapsOwnBooking([{ status: "held", hold_expires_at: future, slot: [slot] }], "2026-12-09T05:40:00.000Z", "2026-12-09T05:55:00.000Z", now)).toBe(true);
  });

  it("allows a different time, back-to-back times, expired holds and closed slots", () => {
    expect(overlapsOwnBooking([{ status: "confirmed", hold_expires_at: null, slot }], slot.ends_at, "2026-12-09T06:00:00.000Z", now)).toBe(false);
    expect(overlapsOwnBooking([{ status: "held", hold_expires_at: "2026-12-07T01:00:00.000Z", slot }], slot.starts_at, slot.ends_at, now)).toBe(false);
    expect(overlapsOwnBooking([{ status: "confirmed", hold_expires_at: null, slot: { ...slot, status: "cancelled" } }], slot.starts_at, slot.ends_at, now)).toBe(false);
    expect(overlapsOwnBooking([], slot.starts_at, slot.ends_at, now)).toBe(false);
  });
});
