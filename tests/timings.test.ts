import { describe, expect, it } from "vitest";
import { allRows } from "../src/lib/all-rows";
import { batchOf, groupTimes, hourName, planTimes } from "../src/lib/timings";

const day = "2027-03-01";
const plan = (extra: Partial<Parameters<typeof planTimes>[0]> = {}) =>
  planTimes({ days: [day], fromHour: 8, toHour: 20, minutes: 15, now: 0, ...extra });

describe("counselling timings", () => {
  it("makes 48 quarter hours from 8 am to 8 pm in Indian time", () => {
    const times = plan();
    expect(times).toHaveLength(48);
    expect(times[0]).toEqual({ startsAt: "2027-03-01T02:30:00.000Z", endsAt: "2027-03-01T02:45:00.000Z" });
    expect(times.at(-1)!.endsAt).toBe("2027-03-01T14:30:00.000Z");
  });

  it("leaves out past and clashing times but keeps neighbours", () => {
    // 8:00 to 8:15 IST is taken, and the clock has reached 9:00 IST
    const taken = [{ start: "2027-03-01T04:30:00Z", end: "2027-03-01T04:45:00Z" }];
    const times = plan({ now: Date.parse("2027-03-01T03:30:00Z"), taken });
    expect(times).toHaveLength(48 - 5 - 1);
    expect(times.map((t) => t.startsAt)).not.toContain("2027-03-01T04:30:00.000Z");
    expect(times.map((t) => t.startsAt)).toContain("2027-03-01T04:45:00.000Z");
  });

  it("never runs past closing time", () => {
    expect(plan({ toHour: 9, minutes: 25 })).toHaveLength(2);
  });

  it("groups into two batches, then hours", () => {
    const grouped = groupTimes([...plan()].reverse()).get(day)!;
    expect([...grouped.morning.keys()]).toEqual([8, 9, 10, 11]);
    expect([...grouped.evening.keys()]).toEqual([12, 13, 14, 15, 16, 17, 18, 19]);
    expect(grouped.morning.get(8)).toHaveLength(4);
    expect(grouped.morning.get(8)![0].startsAt).toBe("2027-03-01T02:30:00.000Z");
  });

  it("splits at noon and names hours plainly", () => {
    expect(batchOf("2027-03-01T06:15:00Z")).toBe("morning"); // 11:45 IST
    expect(batchOf("2027-03-01T06:30:00Z")).toBe("evening"); // 12:00 IST
    expect([8, 12, 13, 20].map(hourName)).toEqual(["8 am", "12 noon", "1 pm", "8 pm"]);
  });
});

describe("reading long lists", () => {
  const source = Array.from({ length: 25 }, (_, i) => i);
  const page = async (from: number, to: number) => ({ data: source.slice(from, to + 1), error: null });

  it("collects every page", async () => {
    expect((await allRows(page, 10)).data).toEqual(source);
    expect((await allRows(page, 5)).data).toEqual(source);
  });

  it("reports errors and refuses to return a partial list", async () => {
    expect((await allRows(async () => ({ data: null, error: { message: "boom" } }))).error?.message).toBe("boom");
    expect((await allRows(page, 5, 2)).error).not.toBeNull();
  });
});
