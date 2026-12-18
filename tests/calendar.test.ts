import { createVerify, generateKeyPairSync } from "node:crypto";
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dayRange, eventId, isDay, isMonth, istDay, monthGrid, isClosed, istClock, istWeekday, nextWeekday, offDayEvent, offDayEventId, periodEvent, studentWhatsApp, weeklyEvent, weeklyEventId, shiftMonth, slotEvent } from "../src/lib/calendar-core";
import { serviceAccountAssertion } from "../src/lib/google-assertion";
import { DEFAULT_RESOURCES, isPdf, resourceUrl } from "../src/lib/resources";

describe("calendar days", () => {
  it("uses the Indian calendar day", () => {
    expect(istDay("2026-12-31T18:29:59Z")).toBe("2026-12-31");
    expect(istDay("2026-12-31T18:30:00Z")).toBe("2027-01-01");
  });

  it("validates input", () => {
    expect(isDay("2028-02-29")).toBe(true);
    for (const bad of ["2027-02-29", "2027-13-01", "27-01-01", "", "2027-01-01x"]) expect(isDay(bad), bad).toBe(false);
    expect(isMonth("2027-12")).toBe(true);
    expect(isMonth("2027-13")).toBe(false);
  });

  it("expands ranges and rejects reversed or very long ones", () => {
    expect(dayRange("2027-01-30", "2027-02-02")).toEqual(["2027-01-30", "2027-01-31", "2027-02-01", "2027-02-02"]);
    expect(dayRange("2027-01-05", "2027-01-05")).toEqual(["2027-01-05"]);
    expect(dayRange("2027-01-05", "2027-01-04")).toBeNull();
    expect(dayRange("2027-01-01", "2027-12-31")).toBeNull();
  });

  it("builds a Monday-first month grid", () => {
    const grid = monthGrid("2026-12"); // 1 December 2026 is a Tuesday
    expect(grid.slice(0, 2)).toEqual([null, "2026-12-01"]);
    expect(grid.length % 7).toBe(0);
    expect(grid.filter(Boolean)).toHaveLength(31);
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
  });
});

describe("Google Calendar requests", () => {
  const slot = { id: "3F2504E0-4F89-11D3-9A0C-0305E82C3301", startsAt: "2027-01-05T04:30:00Z", endsAt: "2027-01-05T05:15:00Z", title: "One-to-one" };

  it("derives a stable event id in the characters Google allows", () => {
    expect(eventId(slot.id)).toMatch(/^[a-v0-9]{5,1024}$/);
    expect(eventId(slot.id)).toBe(eventId(slot.id.toLowerCase()));
  });

  it("sends names and a link, nothing else about students", () => {
    const event = slotEvent(slot, ["Asha", "Ravi"], "https://example.test/admin/calendar");
    expect(event.summary).toBe("KITES: One-to-one (2 booked)");
    expect(event.description).toBe("Asha\nRavi\n\nDetails: https://example.test/admin/calendar");
    expect(event.status).toBe("confirmed");
  });

  it("signs the service account request with the private key", () => {
    const { publicKey, privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });
    const [header, claims, signature] = serviceAccountAssertion("bot@example.test", privateKey, 1_000_000).split(".");
    expect(createVerify("RSA-SHA256").update(`${header}.${claims}`).verify(publicKey, signature, "base64url")).toBe(true);
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toMatchObject({
      iss: "bot@example.test", aud: "https://oauth2.googleapis.com/token", iat: 1000, exp: 4600,
    });
  });
});

describe("resources", () => {
  it("recognises a PDF by its content", () => {
    expect(isPdf(Buffer.from("%PDF-1.7"))).toBe(true);
    expect(isPdf(Buffer.from("<html>"))).toBe(false);
    expect(isPdf(Buffer.from(""))).toBe(false);
  });

  it("ships every default file", () => {
    for (const r of DEFAULT_RESOURCES) expect(existsSync(`public${r.filePath}`), r.filePath).toBe(true);
  });

  it("builds download links", () => {
    expect(resourceUrl({ filePath: "/resources/a.pdf", title: "A" }, "https://x.supabase.co")).toBe("/resources/a.pdf");
    expect(resourceUrl({ filePath: "abc.pdf", title: "My Sheet: 2!" }, "https://x.supabase.co"))
      .toBe("https://x.supabase.co/storage/v1/object/public/resources/abc.pdf?download=my-sheet-2.pdf");
  });
});

describe("off days in Google Calendar", () => {
  it("is a red all-day banner that ends the next day, with the reason in the title", () => {
    const event = offDayEvent("2026-12-31", "Annual holiday", "https://site/admin/calendar");
    expect(event.start).toEqual({ date: "2026-12-31" });
    expect(event.end).toEqual({ date: "2027-01-01" });
    expect(event.summary).toBe("🚫 KITES closed: Annual holiday");
    expect(event.colorId).toBe("11");
    expect(event.description).toContain("No counselling sessions can be booked");
    expect(event.description).toContain("https://site/admin/calendar");
  });

  it("still reads clearly with no note, and its id is valid for Google and differs from slot ids", () => {
    expect(offDayEvent("2026-12-31", "  ", "u").summary).toBe("🚫 KITES closed (day off)");
    expect(offDayEventId("2026-12-31")).toBe("kitesoff20261231");
    expect(offDayEventId("2026-12-31")).toMatch(/^[a-v0-9]{5,1024}$/);
  });
});

describe("unavailable hours and affected sessions", () => {
  const slot = { startsAt: "2027-03-15T04:30:00Z", endsAt: "2027-03-15T05:15:00Z" }; // 10:00 to 10:45 IST
  it("finds sessions on an off day or overlapping an unavailable period", () => {
    expect(isClosed(slot, [], [])).toBe(false);
    expect(isClosed(slot, ["2027-03-15"], [])).toBe(true);
    expect(isClosed(slot, ["2027-03-16"], [])).toBe(false);
    expect(isClosed(slot, [], [{ startsAt: "2027-03-15T05:00:00Z", endsAt: "2027-03-15T06:00:00Z" }])).toBe(true);
    expect(isClosed(slot, [], [{ startsAt: "2027-03-15T03:30:00Z", endsAt: "2027-03-15T04:30:00Z" }])).toBe(false); // ends as it starts
  });

  it("describes the hours in Google, red and timed", () => {
    const event = periodEvent({ id: "a-b", startsAt: slot.startsAt, endsAt: slot.endsAt, note: "Hospital visit" }, "https://site/x");
    expect(event.summary).toBe("🚫 KITES unavailable: Hospital visit");
    expect(event.start).toEqual({ dateTime: slot.startsAt });
    expect(event.id).toBe("kitesbreakab");
    expect(event.id).toMatch(/^[a-v0-9]{5,1024}$/);
  });

  it("builds a WhatsApp link only from a usable number", () => {
    expect(studentWhatsApp("98765 43210", "Hi there")).toBe("https://wa.me/919876543210?text=Hi%20there");
    expect(studentWhatsApp("+91 98765-43210", "x")).toContain("wa.me/919876543210");
    expect(studentWhatsApp("098765 43210", "x")).toContain("wa.me/919876543210");
    expect(studentWhatsApp("123", "x")).toBeNull();
    expect(studentWhatsApp("", "x")).toBeNull();
  });
});

describe("every week", () => {
  // 2027-03-15 is a Monday; 10:00 to 10:45 IST
  const slot = { startsAt: "2027-03-15T04:30:00Z", endsAt: "2027-03-15T05:15:00Z" };

  it("knows weekdays and clock times in Indian time", () => {
    expect(istWeekday("2027-03-15")).toBe(1);
    expect(istWeekday("2027-03-21")).toBe(7);
    expect(istClock(slot.startsAt)).toBe("10:00");
    expect(nextWeekday("2027-03-15", 1)).toBe("2027-03-15");
    expect(nextWeekday("2027-03-16", 1)).toBe("2027-03-22");
    expect(nextWeekday("2027-03-15", 7)).toBe("2027-03-21");
  });

  it("closes only overlapping hours on the right weekday", () => {
    expect(isClosed(slot, [], [], [{ weekday: 1, from: "10:30", to: "11:00" }])).toBe(true);
    expect(isClosed(slot, [], [], [{ weekday: 1, from: "10:45", to: "11:00" }])).toBe(false); // starts as it ends
    expect(isClosed(slot, [], [], [{ weekday: 1, from: "09:00", to: "10:00" }])).toBe(false); // ends as it starts
    expect(isClosed(slot, [], [], [{ weekday: 2, from: "00:00", to: "24:00" }])).toBe(false);
    expect(isClosed(slot, [], [], [{ weekday: 1, from: "00:00", to: "24:00" }])).toBe(true);
  });

  it("builds a repeating red Google event with a valid id", () => {
    const whole = weeklyEvent({ id: "ab-cd", weekday: 7, from: "00:00", to: "24:00", note: "" }, "2027-03-21", "u");
    expect(whole.summary).toBe("🚫 KITES closed every Sunday");
    expect(whole.start).toEqual({ date: "2027-03-21" });
    expect(whole.recurrence).toEqual(["RRULE:FREQ=WEEKLY;BYDAY=SU"]);
    const lunch = weeklyEvent({ id: "ab-cd", weekday: 1, from: "13:00", to: "14:00", note: "Lunch" }, "2027-03-15", "u");
    expect(lunch.summary).toBe("🚫 KITES unavailable every Monday: Lunch");
    expect(lunch.start).toEqual({ dateTime: "2027-03-15T13:00:00", timeZone: "Asia/Kolkata" });
    expect(weeklyEventId("ab-cd")).toMatch(/^[a-v0-9]{5,1024}$/);
  });
});
