"use client";

import { ChevronLeft, ChevronRight, Sun, Sunset } from "lucide-react";
import { useMemo, useState } from "react";
import type { Slot } from "@/lib/data/counselling";
import { TIME_ZONE } from "@/lib/format";
import { BATCHES, groupTimes, hourName, type BatchId } from "@/lib/timings";

const dayLabel = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-IN", { ...options, timeZone: TIME_ZONE }).format(new Date(`${day}T12:00:00+05:30`));
const clock = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: TIME_ZONE }).format(new Date(iso));

const free = (slots: Slot[]) => slots.filter((s) => s.seatsLeft > 0).length;

const DATES_SHOWN = 4;

/**
 * Narrows a long list of short sessions: day, then batch, then hour, then time.
 * Each step has its own fixed place, so choosing never pushes the page down.
 */
export function TimePicker({ slots, selected, onSelect }: { slots: Slot[]; selected: string; onSelect: (id: string) => void }) {
  const days = useMemo(() => groupTimes(slots), [slots]);
  const dayKeys = [...days.keys()];
  const everything = (day: string) => BATCHES.flatMap((b) => [...days.get(day)![b.id].values()].flat());

  const [pickedDay, setDay] = useState("");
  const [pickedBatch, setBatch] = useState<BatchId | "">("");
  const [pickedHour, setHour] = useState<number | null>(null);
  const [pickedPage, setPage] = useState<number | null>(null);

  // start on the first day, batch and hour that still have a free time
  const day = days.has(pickedDay) ? pickedDay : dayKeys.find((d) => free(everything(d))) ?? dayKeys[0];
  const batches = days.get(day)!;
  const count = (id: BatchId) => free([...batches[id].values()].flat());
  const batch: BatchId = pickedBatch || (count("morning") ? "morning" : "evening");
  const hours = [...batches[batch].entries()];
  const hour = hours.find(([h]) => h === pickedHour) ?? hours.find(([, times]) => free(times)) ?? hours[0];

  const lastPage = Math.ceil(dayKeys.length / DATES_SHOWN) - 1;
  const page = Math.min(pickedPage ?? Math.floor(dayKeys.indexOf(day) / DATES_SHOWN), lastPage);
  const shown = dayKeys.slice(page * DATES_SHOWN, (page + 1) * DATES_SHOWN);
  const arrow = "grid w-9 shrink-0 place-items-center rounded-sm border border-line-strong bg-surface text-brand disabled:cursor-not-allowed disabled:opacity-35";
  const choice = "rounded-sm border border-line-strong bg-surface aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-white disabled:cursor-not-allowed disabled:bg-sand disabled:text-muted";

  return (
    <div className="min-w-0 space-y-5">
      <fieldset className="min-w-0">
        <legend className="label mb-2">1. Date</legend>
        <div className="flex gap-1.5">
          {lastPage > 0 && (
            <button type="button" className={arrow} disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Earlier dates">
              <ChevronLeft aria-hidden size={18} />
            </button>
          )}
          <div className="grid min-w-0 flex-1 grid-cols-4 gap-1.5">
            {shown.map((key) => {
              const open = free(everything(key));
              return (
                <button
                  key={key} type="button" aria-pressed={key === day}
                  onClick={() => { setDay(key); setBatch(""); setHour(null); onSelect(""); }}
                  className={`flex flex-col items-center px-1 py-2 ${choice}`}
                >
                  <span className="text-xs">{dayLabel(key, { weekday: "short" })}</span>
                  <span className="font-display text-sm font-extrabold">{dayLabel(key, { day: "numeric", month: "short" })}</span>
                  <span className="text-[0.6875rem]">{open ? `${open} free` : "Full"}</span>
                </button>
              );
            })}
          </div>
          {lastPage > 0 && (
            <button type="button" className={arrow} disabled={page === lastPage} onClick={() => setPage(page + 1)} aria-label="Later dates">
              <ChevronRight aria-hidden size={18} />
            </button>
          )}
        </div>
      </fieldset>

      <fieldset>
        <legend className="label mb-2">2. Morning or later?</legend>
        <div className="grid grid-cols-2 gap-1.5">
          {BATCHES.map((b) => {
            const Icon = b.id === "morning" ? Sun : Sunset;
            const open = count(b.id);
            return (
              <button
                key={b.id} type="button" aria-pressed={b.id === batch}
                onClick={() => { setBatch(b.id); setHour(null); onSelect(""); }}
                className={`flex min-h-14 items-center gap-2 px-3 py-2 text-left ${choice}`}
              >
                <Icon aria-hidden size={18} className="shrink-0" />
                <span>
                  <span className="block text-sm font-bold leading-5">{b.label}</span>
                  <span className="block text-xs">{open ? `${open} free` : "None free"}</span>
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset>
        <legend className="label mb-2">3. Hour</legend>
        {/* room for two rows, the most either batch needs */}
        <div className="min-h-[5.875rem]">
          {hours.length === 0 ? <p className="text-sm text-muted">No times in this batch on this date.</p> : (
            <div className="grid grid-cols-4 gap-1.5">
              {hours.map(([h, times]) => (
                <button
                  key={h} type="button" disabled={!free(times)} aria-pressed={h === hour?.[0]}
                  onClick={() => { setHour(h); onSelect(""); }}
                  className={`min-h-11 px-1 text-sm font-bold disabled:font-normal disabled:line-through ${choice}`}
                >
                  {hourName(h)}
                </button>
              ))}
            </div>
          )}
        </div>
      </fieldset>

      <fieldset>
        <legend className="label mb-2">
          4. Time{hour && <span className="font-normal text-muted"> · {hourName(hour[0])} to {hourName(hour[0] + 1)}</span>}
        </legend>
        <div className="min-h-[6.875rem] rounded-sm bg-wash p-2 @md:min-h-[3.75rem]">
          <div className="grid grid-cols-2 gap-1.5 @md:grid-cols-4">
            {hour?.[1].map((slot) => (
              <button
                key={slot.id} type="button" disabled={slot.seatsLeft < 1}
                aria-pressed={selected === slot.id} onClick={() => onSelect(slot.id)}
                className={`min-h-11 px-1 text-sm font-bold disabled:font-normal disabled:line-through ${choice}`}
              >
                {clock(slot.startsAt)}
                {slot.seatsLeft < 1 && <span className="sr-only"> (booked)</span>}
              </button>
            ))}
          </div>
        </div>
      </fieldset>
    </div>
  );
}
