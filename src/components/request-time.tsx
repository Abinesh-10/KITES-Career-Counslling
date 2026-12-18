"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { requestTime } from "@/app/actions/time-requests";
import { ActionForm, SubmitButton, useFormResult } from "@/components/form";
import type { Service } from "@/lib/data/counselling";
import { formatDateTime, formatPrice } from "@/lib/format";
import { earliestRequest, requestDays, requestTimes, requestTimesOn, REQUEST_MAX_DAYS, REQUEST_MIN_LEAD_HOURS } from "@/lib/time-request";

const istToday = (at: Date) => at.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const dayName = (day: string) =>
  new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(new Date(`${day}T12:00:00+05:30`));

const CLOSED_MESSAGE = "KITES is closed on that day. Please choose another day.";

type Props = { service: Service; signedIn: boolean; offDays?: string[] };

/**
 * "None of these times suit me": the student picks any day and time. Nothing is booked and nothing
 * is paid; it goes to the counsellor, who approves or declines it.
 */
export function RequestTime({ service, signedIn, offDays = [] }: Props) {
  // what is allowed depends on the clock, so it is worked out in the browser and kept fresh
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const times = requestTimes(service.durationMinutes);
  const earliest = now && earliestRequest(service.durationMinutes, now, offDays);
  const first = times[0]?.label, last = times.at(-1)?.label;
  // upcoming closed days, so the student knows before choosing
  const upcoming = now ? offDays.filter((d) => d >= istToday(now) && d <= requestDays(now).last) : [];
  const closedSoon = upcoming.slice(0, 6), closedMore = upcoming.length - closedSoon.length;

  return (
    <div className="grid grid-cols-1 gap-6 @3xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] @3xl:gap-8">
      <ActionForm action={requestTime} className="min-w-0 space-y-4">
        <input type="hidden" name="serviceId" value={service.id} />
        <dl className="space-y-1.5 rounded-sm border border-line bg-paper p-3 text-sm leading-6">
          <div className="flex flex-wrap gap-x-2"><dt className="text-muted">Time now:</dt><dd className="font-bold">{now ? formatDateTime(now.toISOString()) : "…"}</dd></div>
          <div className="flex flex-wrap gap-x-2"><dt className="text-muted">Earliest you can ask for:</dt><dd className="font-bold">{earliest ? formatDateTime(earliest) : "…"}</dd></div>
          <div className="flex flex-wrap gap-x-2"><dt className="text-muted">Start times:</dt><dd>{first} to {last}, every 15 minutes, up to {REQUEST_MAX_DAYS} days ahead (Indian time)</dd></div>
          {closedSoon.length > 0 && <div className="flex flex-wrap gap-x-2"><dt className="text-muted">KITES is closed on:</dt><dd>{closedSoon.map(dayName).join(", ")}{closedMore > 0 && ` and ${closedMore} more`}</dd></div>}
        </dl>
        <Fields service={service} signedIn={signedIn} offDays={offDays} now={now} />
      </ActionForm>

      <div className="space-y-2 self-start rounded-md border border-line bg-paper p-4 text-sm leading-6 sm:p-5">
        <p className="font-bold text-brand">How this works</p>
        <ol className="list-decimal space-y-1 pl-5 text-muted">
          <li>You send the day and time you would like. You don’t pay anything yet.</li>
          <li>KITES checks it. It is <strong className="text-ink">not booked</strong> until it is approved.</li>
          <li>If it is approved, you get an email and the time is held for you for 48 hours. Pay from My bookings to confirm it.</li>
        </ol>
        <p className="text-muted">
          {service.durationMinutes} minutes · {formatPrice(service.pricePaise)} · KITES needs {REQUEST_MIN_LEAD_HOURS} hours’ notice, counted from now. All times are Indian Standard Time.
        </p>
      </div>
    </div>
  );
}

function Fields({ service, signedIn, offDays, now }: Props & { now: Date | null }) {
  const result = useFormResult();
  const id = useId();
  // kept in state so a refused request doesn't wipe what the student chose
  const [day, setDay] = useState("");
  const [time, setTime] = useState("");
  const [note, setNote] = useState("");
  // the server’s complaint about a field goes away once the student changes it
  const [answered, setAnswered] = useState<unknown>(null);
  const errors = answered === result ? undefined : result.errors;
  // after every answer the browser empties the form; a dropdown has to be rebuilt to keep its choice
  const [rebuilt, setRebuilt] = useState(0);
  useEffect(() => {
    if (result.ok) { setDay(""); setTime(""); setNote(""); }
    setRebuilt((n) => n + 1);
  }, [result]);

  const { first, last } = requestDays(now ?? new Date(), service.durationMinutes, offDays);
  const options = day ? requestTimesOn(day, service.durationMinutes, now ?? new Date()) : requestTimes(service.durationMinutes).map((t) => ({ ...t, tooSoon: false }));
  const chosen = options.find((o) => o.value === time);
  const timeValue = chosen && !chosen.tooSoon ? time : "";
  const closed = offDays?.includes(day) ?? false;
  const dayError = closed ? CLOSED_MESSAGE : errors?.day;
  const timeError = errors?.time;

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="field">
          <label htmlFor={`${id}-day`} className="label">Day</label>
          <input
            id={`${id}-day`} name="day" type="date" className="input" required
            min={now ? first : undefined} max={now ? last : undefined}
            value={day} onChange={(e) => { setDay(e.target.value); setAnswered(result); }}
            aria-invalid={dayError ? true : undefined} aria-describedby={dayError ? `${id}-day-error` : undefined}
          />
          {dayError && <p id={`${id}-day-error`} role="alert" className="field-error">{dayError}</p>}
        </div>
        <div className="field">
          <label htmlFor={`${id}-time`} className="label">Time</label>
          <select
            key={rebuilt} id={`${id}-time`} name="time" className="input" required
            value={timeValue} onChange={(e) => { setTime(e.target.value); setAnswered(result); }}
            aria-invalid={timeError ? true : undefined} aria-describedby={timeError ? `${id}-time-error` : undefined}
          >
            <option value="" disabled>{day ? "Choose a time" : "Choose a day first"}</option>
            {options.map((o) => (
              <option key={o.value} value={o.value} disabled={o.tooSoon}>{o.label}{o.tooSoon ? " (too soon)" : ""}</option>
            ))}
          </select>
          {timeError && <p id={`${id}-time-error`} role="alert" className="field-error">{timeError}</p>}
        </div>
      </div>
      <div className="field">
        <label htmlFor={`${id}-note`} className="label">What would you like help with? (optional)</label>
        <textarea id={`${id}-note`} name="note" rows={4} maxLength={1000} className="input" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {signedIn
        ? <SubmitButton className="btn btn-primary" pendingLabel="Sending…" disabled={closed}>Send request</SubmitButton>
        : <Link href="/login?next=/counselling" className="btn btn-primary">Log in to ask for a time</Link>}
    </>
  );
}
