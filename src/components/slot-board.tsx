import { ChevronLeft, ChevronRight, X } from "lucide-react";
import Link from "next/link";
import { cancelSlot, updateSlot } from "@/app/actions/admin";
import { removeUnbookedTimes } from "@/app/actions/admin-timings";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { dayStart } from "@/lib/calendar-core";
import { TIME_ZONE } from "@/lib/format";
import { BATCHES, groupTimes, hourName } from "@/lib/timings";

export type SlotRow = {
  id: string; starts_at: string; capacity: number; status: string; meeting_details: string;
  bookings: { status: string; hold_expires_at: string | null; student: { id: string; full_name: string; email: string } | null }[];
};

const DAYS_SHOWN = 7;

const dayName = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-IN", { ...options, timeZone: TIME_ZONE }).format(dayStart(day));
const clock = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: TIME_ZONE }).format(new Date(iso));

/** confirmed bookings, and unpaid ones whose hold is still running */
function seats(slot: SlotRow) {
  const confirmed = slot.bookings.filter((b) => b.status === "confirmed");
  const waiting = slot.bookings.filter((b) => b.status === "held" && b.hold_expires_at && new Date(b.hold_expires_at) > new Date());
  return { confirmed, waiting, taken: confirmed.length + waiting.length };
}

/** What one time button says. Words as well as colour, so neither is needed alone. */
function describe(slot: SlotRow) {
  const { confirmed, waiting, taken } = seats(slot);
  if (slot.status !== "open") return { label: "Cancelled", look: "border-line bg-sand text-muted line-through" };
  if (slot.capacity > 1) {
    return { label: `${taken} of ${slot.capacity} taken`, look: taken ? "border-lagoon bg-wash text-brand" : "border-line-strong bg-surface text-brand" };
  }
  if (confirmed.length) return { label: "Booked", look: "border-lagoon bg-wash text-brand" };
  if (waiting.length) return { label: "Payment pending", look: "border-warn bg-warn-wash text-warn" };
  return { label: "Free", look: "border-line-strong bg-surface text-brand" };
}

/** Everything about one time, shown under its hour. */
function SlotPanel({ slot, closeHref }: { slot: SlotRow; closeHref: string }) {
  const { confirmed, waiting } = seats(slot);
  const people = [...confirmed.map((b) => ({ ...b, note: "confirmed" })), ...waiting.map((b) => ({ ...b, note: "payment pending" }))];
  return (
    <div id="selected-time" className="mt-3 rounded-sm border-2 border-brand bg-surface p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <h4 className="text-lg font-extrabold">{clock(slot.starts_at)} · {describe(slot).label}</h4>
        <Link href={closeHref} scroll={false} className="btn btn-outline btn-sm"><X aria-hidden size={15} /> Close</Link>
      </div>

      {people.length ? (
        <ul className="mt-2 space-y-1 text-sm">
          {people.map((b, i) => (
            <li key={i} className="break-words">
              {b.student ? <Link href={`/admin/students/${b.student.id}`} className="text-link">{b.student.full_name || b.student.email}</Link> : "A student"}
              <span className="text-muted"> · {b.note}</span>
            </li>
          ))}
        </ul>
      ) : <p className="mt-2 text-sm text-muted">Nobody has booked this time.</p>}

      {slot.status === "open" && (
        <div className="mt-4 border-t border-line pt-4">
          <ActionForm key={`edit-${slot.id}`} action={updateSlot} className="space-y-3">
            <input type="hidden" name="slotId" value={slot.id} />
            {slot.capacity > 1
              ? <Field name="capacity" label="Seats" inputMode="numeric" defaultValue={slot.capacity} />
              : <input type="hidden" name="capacity" value={1} />}
            <Field name="meetingDetails" label="Joining or venue details" as="textarea" maxLength={2000} defaultValue={slot.meeting_details} hint="Shown only to students with a confirmed booking." />
            <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Saving…">Save</SubmitButton>
          </ActionForm>
          <ActionForm
            key={`cancel-${slot.id}`} action={cancelSlot} className="mt-4 space-y-2"
            confirm="Cancel this time? Students with confirmed bookings need to be rescheduled or refunded."
          >
            <input type="hidden" name="slotId" value={slot.id} />
            <SubmitButton className="btn btn-danger btn-sm">Cancel this time</SubmitButton>
          </ActionForm>
        </div>
      )}
    </div>
  );
}

/** One day at a time: every time is a button, in a row for its hour. */
export function SlotBoard({ serviceId, slots, day, time }: {
  serviceId: string; slots: SlotRow[]; day?: string; time?: string;
}) {
  const base = `/admin/counselling/${serviceId}`;
  const days = groupTimes(slots.map((s) => ({ ...s, startsAt: s.starts_at })));
  const keys = [...days.keys()];

  if (!keys.length) {
    return (
      <div className="panel px-5 py-8 text-center">
        <p className="font-bold">No upcoming timings</p>
        <Link href={`${base}?view=add`} className="btn btn-primary mt-4">Add times</Link>
      </div>
    );
  }

  const selected = day && days.has(day) ? day : keys[0];
  const page = Math.floor(keys.indexOf(selected) / DAYS_SHOWN);
  const shown = keys.slice(page * DAYS_SHOWN, (page + 1) * DAYS_SHOWN);
  const earlier = keys[(page - 1) * DAYS_SHOWN];
  const later = keys[(page + 1) * DAYS_SHOWN];
  const slotsOn = (key: string) => BATCHES.flatMap((b) => [...days.get(key)![b.id].values()].flat());
  const summary = (key: string) => {
    const open = slotsOn(key).filter((s) => s.status === "open");
    const booked = open.reduce((n, s) => n + seats(s).taken, 0);
    return booked ? `${booked} booked` : `${open.length} ${open.length === 1 ? "time" : "times"}`;
  };
  const dayHref = (key: string) => `${base}?day=${key}`;
  const longName = dayName(selected, { weekday: "long", day: "numeric", month: "long" });

  return (
    <>
      <nav aria-label="Dates with timings">
        <ul className="grid grid-cols-4 gap-2 sm:grid-cols-7">
          {shown.map((key) => (
            <li key={key}>
              <Link
                href={dayHref(key)} scroll={false} aria-current={key === selected ? "date" : undefined}
                className="flex h-full flex-col items-center rounded-sm border border-line-strong bg-surface px-1 py-2 text-center aria-[current=date]:border-brand aria-[current=date]:bg-brand aria-[current=date]:text-white"
              >
                <span className="text-xs font-bold">{dayName(key, { weekday: "short" })}</span>
                <span className="font-display font-extrabold">{dayName(key, { day: "numeric", month: "short" })}</span>
                <span className="text-xs">{summary(key)}</span>
              </Link>
            </li>
          ))}
        </ul>
        {(earlier || later) && (
          <div className="mt-2 flex justify-between gap-3">
            {earlier ? <Link href={dayHref(earlier)} scroll={false} className="btn btn-outline btn-sm"><ChevronLeft aria-hidden size={15} /> Earlier dates</Link> : <span />}
            {later ? <Link href={dayHref(later)} scroll={false} className="btn btn-outline btn-sm">Later dates <ChevronRight aria-hidden size={15} /></Link> : <span />}
          </div>
        )}
      </nav>

      <div className="panel mt-4 p-4 sm:p-6">
        <h2 className="text-xl font-extrabold">{longName}</h2>
        <p className="mt-1 text-sm text-muted">Select a time to see who booked it, edit it or cancel it.</p>

        {BATCHES.map((batch) => {
          const hours = [...days.get(selected)![batch.id].entries()];
          if (!hours.length) return null;
          return (
            <section key={batch.id} aria-label={batch.label} className="mt-6">
              <h3 className="border-b-2 border-brand pb-2 font-bold">{batch.label}</h3>
              {hours.map(([hour, list]) => {
                const open = list.find((s) => s.id === time);
                return (
                  <div key={hour} className="border-b border-line py-3">
                    <div className="grid gap-2 sm:grid-cols-[6rem_1fr] sm:items-center">
                      <p className="text-sm font-bold text-muted">{hourName(hour)}</p>
                      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {list.map((slot) => {
                          const { label, look } = describe(slot);
                          return (
                            <li key={slot.id}>
                              <Link
                                href={`${dayHref(selected)}${slot.id === time ? "" : `&time=${slot.id}`}`}
                                scroll={false} aria-current={slot.id === time ? "true" : undefined}
                                className={`flex min-h-14 flex-col items-center justify-center rounded-sm border px-2 py-1.5 text-center hover:border-brand aria-[current=true]:ring-2 aria-[current=true]:ring-brand ${look}`}
                              >
                                <span className="text-sm font-bold">{clock(slot.starts_at)}</span>
                                <span className="text-xs">{label}</span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                    {open && <SlotPanel slot={open} closeHref={dayHref(selected)} />}
                  </div>
                );
              })}
            </section>
          );
        })}

        <ActionForm
          key={selected} action={removeUnbookedTimes} className="mt-6 space-y-2"
          confirm={`Remove every unbooked time on ${longName}?`}
        >
          <input type="hidden" name="serviceId" value={serviceId} />
          <input type="hidden" name="day" value={selected} />
          <SubmitButton className="btn btn-danger btn-sm" pendingLabel="Removing…">Remove this day’s unbooked times</SubmitButton>
        </ActionForm>
      </div>
    </>
  );
}
