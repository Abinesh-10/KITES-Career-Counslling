"use client";

import { useRef, useState } from "react";
import { openTimes } from "@/app/actions/admin-timings";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { addDays } from "@/lib/calendar-core";
import { BATCHES, DAY_END_HOUR, DAY_START_HOUR, hourName } from "@/lib/timings";

const MAX_DAYS = 31;
const hours = Array.from({ length: DAY_END_HOUR - DAY_START_HOUR + 1 }, (_, i) => DAY_START_HOUR + i);

const DAY_PRESETS = [
  { label: "Tomorrow", days: 1 },
  { label: "Next 7 days", days: 7 },
  { label: "Next 30 days", days: 30 },
];
const HOUR_PRESETS = [
  { label: "Morning", from: DAY_START_HOUR, to: BATCHES[0].until },
  { label: "Afternoon & evening", from: BATCHES[0].until, to: DAY_END_HOUR },
  { label: "Full day", from: DAY_START_HOUR, to: DAY_END_HOUR },
];

const chip = "btn btn-outline btn-sm aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-white";

/** Opens many one-to-one times at once, and says exactly what that will do before it does it. */
export function AddTimesForm({ serviceId, minutes, today, tomorrow }: {
  serviceId: string; minutes: number; today: string; tomorrow: string;
}) {
  const form = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState({ from: tomorrow, to: tomorrow, fromHour: DAY_START_HOUR, toHour: DAY_END_HOUR });

  // read what is in the fields, so typing, presets and echoed values all agree
  const read = () => {
    const get = (name: string) => (form.current?.querySelector(`[name="${name}"]`) as HTMLInputElement | null)?.value ?? "";
    setValue({ from: get("from"), to: get("to"), fromHour: Number(get("fromHour")), toHour: Number(get("toHour")) });
  };
  const put = (name: string, next: string | number) => {
    const element = form.current?.querySelector(`[name="${name}"]`) as HTMLInputElement | null;
    if (element) element.value = String(next);
  };
  const choose = (fields: Record<string, string | number>) => {
    Object.entries(fields).forEach(([name, next]) => put(name, next));
    read();
  };

  const days = /^\d{4}-\d{2}-\d{2}$/.test(value.from) && /^\d{4}-\d{2}-\d{2}$/.test(value.to)
    ? Math.round((Date.parse(`${value.to}T00:00:00Z`) - Date.parse(`${value.from}T00:00:00Z`)) / 86_400_000) + 1
    : 0;
  const perDay = value.toHour > value.fromHour ? Math.floor(((value.toHour - value.fromHour) * 60) / minutes) : 0;

  let summary: { ok: boolean; text: string };
  if (days < 1) summary = { ok: false, text: "Choose the first and last day." };
  else if (value.from < today) summary = { ok: false, text: "The first day can’t be in the past." };
  else if (days > MAX_DAYS) summary = { ok: false, text: `That is ${days} days. Choose at most ${MAX_DAYS}.` };
  else if (!perDay) summary = { ok: false, text: "Choose an end time that is after the start time." };
  else summary = {
    ok: true,
    text: `Adds up to ${days * perDay} times: ${perDay} a day for ${days} ${days === 1 ? "day" : "days"}, ${hourName(value.fromHour)} to ${hourName(value.toHour)}. Off days, past times and times that already exist are skipped.`,
  };

  const lastDay = (count: number) => addDays(tomorrow, count - 1);

  return (
    <div ref={form} onChange={read}>
      <ActionForm action={openTimes} className="space-y-7">
        <input type="hidden" name="serviceId" value={serviceId} />

        <fieldset className="space-y-3">
          <legend className="text-base font-extrabold"><span className="text-lagoon">1.</span> Which days?</legend>
          <div className="flex flex-wrap gap-2">
            {DAY_PRESETS.map((preset) => (
              <button
                key={preset.label} type="button" className={chip}
                aria-pressed={value.from === tomorrow && value.to === lastDay(preset.days)}
                onClick={() => choose({ from: tomorrow, to: lastDay(preset.days) })}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="from" label="First day" type="date" min={today} defaultValue={tomorrow} />
            <Field name="to" label="Last day" type="date" min={today} defaultValue={tomorrow} />
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-base font-extrabold"><span className="text-lagoon">2.</span> Which hours each day?</legend>
          <div className="flex flex-wrap gap-2">
            {HOUR_PRESETS.map((preset) => (
              <button
                key={preset.label} type="button" className={chip}
                aria-pressed={value.fromHour === preset.from && value.toHour === preset.to}
                onClick={() => choose({ fromHour: preset.from, toHour: preset.to })}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="fromHour" label="From" as="select" defaultValue={String(DAY_START_HOUR)}>
              {hours.slice(0, -1).map((h) => <option key={h} value={h}>{hourName(h)}</option>)}
            </Field>
            <Field name="toHour" label="To" as="select" defaultValue={String(DAY_END_HOUR)}>
              {hours.slice(1).map((h) => <option key={h} value={h}>{hourName(h)}</option>)}
            </Field>
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-base font-extrabold"><span className="text-lagoon">3.</span> Joining details <span className="font-normal text-muted">(optional)</span></legend>
          <Field name="meetingDetails" label="Shown only to students with a confirmed booking" as="textarea" maxLength={2000} />
        </fieldset>

        <div className="space-y-4 border-t border-line pt-5">
          <p role="status" className={`rounded-sm border px-3 py-2.5 text-sm font-medium ${summary.ok ? "border-lagoon/30 bg-wash text-brand" : "border-warn/30 bg-warn-wash text-warn"}`}>
            {summary.text}
          </p>
          <SubmitButton className="btn btn-primary w-full sm:w-auto" pendingLabel="Adding…">Add times</SubmitButton>
        </div>
      </ActionForm>
    </div>
  );
}
