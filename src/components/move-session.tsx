"use client";

import { useState } from "react";
import { moveSession } from "@/app/actions/admin-calendar";
import { ActionForm, SubmitButton } from "@/components/form";
import type { ActionState } from "@/lib/forms";
import { TIME_ZONE } from "@/lib/format";

export type OpenTime = { id: string; startsAt: string };

const dayOf = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date(iso));
const dayName = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: TIME_ZONE }).format(new Date(iso));
const clock = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: TIME_ZONE }).format(new Date(iso));

/** Pick a new day, then a free time on it, and move the student's session there. */
export function MoveSession({
  bookingId, times, action = moveSession, label = "Move session", empty,
}: {
  bookingId: string; times: OpenTime[];
  action?: (state: ActionState, form: FormData) => Promise<ActionState>;
  label?: string; empty?: string;
}) {
  const days = [...new Map(times.map((t) => [dayOf(t.startsAt), t.startsAt])).entries()];
  const [picked, setDay] = useState("");
  // the chosen day may vanish when the list refreshes (for example after moving), so fall back to the first
  const day = days.some(([key]) => key === picked) ? picked : (days[0]?.[0] ?? "");
  const onDay = times.filter((t) => dayOf(t.startsAt) === day);

  if (!times.length) {
    return (
      <p className="text-sm text-muted">
        {empty ?? "There are no free times to move to yet. Add new times in Services and timings, then come back here."}
      </p>
    );
  }
  return (
    <ActionForm action={action} className="space-y-3">
      <input type="hidden" name="bookingId" value={bookingId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-semibold">
          New day
          <select value={day} onChange={(e) => setDay(e.target.value)} className="input mt-1">
            {days.map(([key, iso]) => <option key={key} value={key}>{dayName(iso)}</option>)}
          </select>
        </label>
        <label className="block text-sm font-semibold">
          New time
          <select key={day} name="slotId" defaultValue={onDay[0]?.id} className="input mt-1">
            {onDay.map((t) => <option key={t.id} value={t.id}>{clock(t.startsAt)}</option>)}
          </select>
        </label>
      </div>
      <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Moving…">{label}</SubmitButton>
    </ActionForm>
  );
}
