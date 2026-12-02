"use client";

import { useState } from "react";
import { addWeekly } from "@/app/actions/admin-calendar";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { WEEKDAYS } from "@/lib/weekdays";

/** Every week: pick a day, then the whole day or some hours of it. */
export function WeeklyForm() {
  const [span, setSpan] = useState<"day" | "hours">("hours");
  return (
    <ActionForm action={addWeekly} className="grid gap-4 sm:grid-cols-2">
      <Field name="weekday" label="Every" as="select" defaultValue="7" className="sm:col-span-2">
        {WEEKDAYS.map((day, i) => <option key={day} value={i + 1}>{day}</option>)}
      </Field>
      <fieldset className="sm:col-span-2">
        <legend className="text-sm font-semibold">Unavailable for</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {([["hours", "Some hours"], ["day", "The whole day"]] as const).map(([value, label]) => (
            <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-sm border border-line-strong px-4 text-sm font-semibold has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-white">
              <input type="radio" name="span" value={value} checked={span === value} onChange={() => setSpan(value)} className="sr-only" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      {span === "hours" && (
        <>
          <Field name="from" label="From" type="time" step={900} defaultValue="13:00" />
          <Field name="to" label="Until" type="time" step={900} defaultValue="14:00" />
        </>
      )}
      <Field name="note" label="Private note (optional)" maxLength={200} className="sm:col-span-2" />
      <SubmitButton className="btn btn-danger sm:w-fit">Save weekly time</SubmitButton>
    </ActionForm>
  );
}
