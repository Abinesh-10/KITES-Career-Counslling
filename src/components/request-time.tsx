"use client";

import Link from "next/link";
import { useState, type ChangeEvent } from "react";
import { requestTime } from "@/app/actions/time-requests";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import type { Service } from "@/lib/data/counselling";
import { formatPrice } from "@/lib/format";
import { requestDays, requestTimes, REQUEST_MIN_LEAD_HOURS } from "@/lib/time-request";

const CLOSED_MESSAGE = "KITES is closed on that day. Please choose another day.";

/**
 * "None of these times suit me": the student picks any day and time. Nothing is booked and nothing
 * is paid; it goes to the counsellor, who approves or declines it.
 */
export function RequestTime({ service, signedIn, offDays = [] }: { service: Service; signedIn: boolean; offDays?: string[] }) {
  const { first, last } = requestDays();
  const [closed, setClosed] = useState("");
  // a date box can't grey out single days, so say it as soon as one is chosen and stop the form being sent
  const checkDay = (e: ChangeEvent<HTMLInputElement>) => {
    const off = offDays.includes(e.currentTarget.value);
    e.currentTarget.setCustomValidity(off ? CLOSED_MESSAGE : "");
    setClosed(off ? e.currentTarget.value : "");
  };
  return (
    <div className="grid grid-cols-1 gap-6 @3xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] @3xl:gap-8">
      <ActionForm action={requestTime} className="min-w-0 space-y-4">
        <input type="hidden" name="serviceId" value={service.id} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="day" label="Day" type="date" min={first} max={last} required onChange={checkDay} hint={closed ? CLOSED_MESSAGE : undefined} />
          <Field name="time" label="Time" as="select" required defaultValue="">
            <option value="" disabled>Choose a time</option>
            {requestTimes(service.durationMinutes).map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Field>
        </div>
        <Field name="note" label="What would you like help with? (optional)" as="textarea" maxLength={1000} />
        {signedIn
          ? <SubmitButton className="btn btn-primary" pendingLabel="Sending…">Send request</SubmitButton>
          : <Link href="/login?next=/counselling" className="btn btn-primary">Log in to ask for a time</Link>}
      </ActionForm>

      <div className="space-y-2 self-start rounded-md border border-line bg-paper p-4 text-sm leading-6 sm:p-5">
        <p className="font-bold text-brand">How this works</p>
        <ol className="list-decimal space-y-1 pl-5 text-muted">
          <li>You send the day and time you would like. You don’t pay anything yet.</li>
          <li>KITES checks it. It is <strong className="text-ink">not booked</strong> until it is approved.</li>
          <li>If it is approved, you get an email and the time is held for you for 48 hours. Pay from My bookings to confirm it.</li>
        </ol>
        <p className="text-muted">{service.durationMinutes} minutes · {formatPrice(service.pricePaise)} · please ask at least {REQUEST_MIN_LEAD_HOURS} hours ahead. All times are Indian Standard Time.</p>
      </div>
    </div>
  );
}
