import type { Metadata } from "next";
import Link from "next/link";
import { cancelForRefund, markDaysOff, markTimeOff, removeWeekly, reopenDay, reopenPeriod, syncCalendarNow } from "@/app/actions/admin-calendar";
import { AdminPage } from "@/components/admin-ui";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { MoveSession, type OpenTime } from "@/components/move-session";
import { Notes, type Note } from "@/components/notes";
import { Notice, StatusBadge } from "@/components/ui";
import { WeeklyForm } from "@/components/weekly-form";
import { allRows } from "@/lib/all-rows";
import { addDays, dayStart, isDay, isMonth, istDay, istWeekday, monthGrid, shiftMonth, studentWhatsApp, WEEKDAYS } from "@/lib/calendar-core";
import { getClosures, getLookAfter } from "@/lib/data/availability";
import { adminDb, must } from "@/lib/data/admin";
import { isGoogleCalendarConfigured } from "@/lib/env.server";
import { formatDateTime, TIME_ZONE } from "@/lib/format";
import { busyTimes } from "@/lib/google-calendar";

export const metadata: Metadata = { title: "Calendar" };

const time = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: TIME_ZONE }).format(new Date(iso));
const longDay = (day: string) =>
  new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: TIME_ZONE }).format(dayStart(day));
const monthName = (month: string) =>
  new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: TIME_ZONE }).format(dayStart(`${month}-01`));

type Booking = {
  id: string; status: string; hold_expires_at: string | null; student_note: string; notes: Note[];
  student: { id: string; full_name: string; email: string; phone: string };
};
type Slot = {
  id: string; service_id: string; starts_at: string; ends_at: string; status: string; capacity: number; meeting_details: string;
  service: { title: string; type: string }; bookings: Booking[];
};

export default async function AdminCalendar({ searchParams }: { searchParams: Promise<{ month?: string; day?: string; moved?: string; from?: string }> }) {
  const params = await searchParams;
  const today = istDay(new Date());
  const month = params.month && isMonth(params.month) ? params.month : today.slice(0, 7);
  const selected = params.day && isDay(params.day) && params.day.startsWith(month)
    ? params.day
    : today.startsWith(month) ? today : `${month}-01`;
  const from = dayStart(`${month}-01`).toISOString();
  const to = dayStart(`${shiftMonth(month, 1)}-01`).toISOString();

  const db = await adminDb();
  const nowIso = new Date().toISOString();
  const [slotResult, offResult, busy, closures] = await Promise.all([
    allRows<unknown>((first, last) => db.from("counselling_slots")
      .select("id, service_id, starts_at, ends_at, status, capacity, meeting_details, service:counselling_services(title, type), bookings:counselling_bookings(id, status, hold_expires_at, student_note, student:profiles(id, full_name, email, phone), notes:counsellor_notes(id, body, booking_id, created_at, updated_at))")
      .gte("starts_at", from).lt("starts_at", to).order("starts_at").order("id").range(first, last)),
    db.from("closed_days").select("day, note").gte("day", `${month}-01`).lt("day", `${shiftMonth(month, 1)}-01`),
    busyTimes(dayStart(selected).toISOString(), dayStart(addDays(selected, 1)).toISOString()),
    getClosures(db),
  ]);
  const slots = must(slotResult) as unknown as Slot[];
  const off = new Map(must(offResult).map((row) => [row.day as string, row.note as string]));
  const leave = closures.offDays.slice(0, 100);
  const periods = closures.hours;
  const periodsByDay = new Map<string, typeof periods>();
  for (const p of periods) periodsByDay.set(istDay(p.starts_at), [...(periodsByDay.get(istDay(p.starts_at)) ?? []), p]);
  const weeklyOn = (day: string) => closures.rules.filter((r) => r.weekday === istWeekday(day));
  const weeklyWhole = (day: string) => weeklyOn(day).some((r) => r.from === "00:00" && r.to === "24:00");
  const lookAfter = await getLookAfter(db, closures.closed);

  // Free times to move a session to, loaded only for services that have a session to move:
  // at least 60 days ahead, and always 30 days past the latest such session.
  const movable = [
    ...lookAfter.map((b) => ({ service: b.slot.service_id, startsAt: b.slot.starts_at })),
    ...slots
      .filter((sl) => istDay(sl.starts_at) === selected && sl.status === "open" && sl.starts_at > nowIso && sl.bookings.some((bk) => bk.status === "confirmed"))
      .map((sl) => ({ service: sl.service_id, startsAt: sl.starts_at })),
  ];
  const latest = movable.reduce((last, m) => (m.startsAt > last ? m.startsAt : last), nowIso);
  const horizon = dayStart(addDays(istDay(latest) > addDays(today, 30) ? istDay(latest) : addDays(today, 30), 30)).toISOString();
  const freeResult = movable.length
    ? await allRows<unknown>((first, last) => db.from("counselling_slots")
      .select("id, service_id, starts_at, ends_at, capacity, bookings:counselling_bookings(status, hold_expires_at)")
      .in("service_id", [...new Set(movable.map((m) => m.service))])
      .eq("status", "open").gt("starts_at", nowIso).lt("starts_at", horizon)
      .order("starts_at").order("id").range(first, last))
    : { data: [], error: null };

  // free times per service: open, not full, and not on an off day or in unavailable hours
  type FreeRow = { id: string; service_id: string; starts_at: string; ends_at: string; capacity: number; bookings: { status: string; hold_expires_at: string | null }[] };
  const freeTimes = new Map<string, OpenTime[]>();
  for (const row of (freeResult.error ? [] : must(freeResult)) as FreeRow[]) {
    const taken = row.bookings.filter((b) => b.status === "confirmed" || (b.status === "held" && b.hold_expires_at && b.hold_expires_at > nowIso)).length;
    if (taken >= row.capacity) continue;
    if (closures.closed({ startsAt: row.starts_at, endsAt: row.ends_at })) continue;
    freeTimes.set(row.service_id, [...(freeTimes.get(row.service_id) ?? []), { id: row.id, startsAt: row.starts_at }]);
  }
  const movesFor = (serviceId: string, currentSlot: string) => (freeTimes.get(serviceId) ?? []).filter((t) => t.id !== currentSlot);

  // shown once, right after a session has been moved
  type Moved = { id: string; student: { full_name: string; email: string; phone: string }; slot: { starts_at: string; service: { title: string } } };
  let moved: (Moved & { was: string | null }) | null = null;
  if (params.moved && /^[0-9a-f-]{36}$/.test(params.moved)) {
    const [m, was] = await Promise.all([
      db.from("counselling_bookings").select("id, student:profiles(full_name, email, phone), slot:counselling_slots(starts_at, service:counselling_services(title))").eq("id", params.moved).maybeSingle(),
      params.from && /^[0-9a-f-]{36}$/.test(params.from)
        ? db.from("counselling_slots").select("starts_at").eq("id", params.from).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    if (m.data) moved = { ...(m.data as unknown as Moved), was: (was.data as { starts_at: string } | null)?.starts_at ?? null };
  }

  const byDay = new Map<string, Slot[]>();
  for (const slot of slots) {
    const day = istDay(slot.starts_at);
    byDay.set(day, [...(byDay.get(day) ?? []), slot]);
  }
  const confirmed = (list: Slot[]) =>
    list.filter((s) => s.status === "open").reduce((n, s) => n + s.bookings.filter((b) => b.status === "confirmed").length, 0);
  // free times still to come: not past, not cancelled, and not confirmed or being held for a student
  const openSlots = (list: Slot[]) => list.filter((s) => s.status === "open" && Date.parse(s.starts_at) > Date.now()
    && !s.bookings.some((b) => b.status === "confirmed" || (b.status === "held" && b.hold_expires_at !== null && Date.parse(b.hold_expires_at) > Date.now()))).length;

  const daySlots = byDay.get(selected) ?? [];
  // a day can hold dozens of free times, so only sessions with bookings are listed
  const relevant = (slot: Slot) => slot.bookings.some((b) => b.status === "confirmed" || b.status === "cancelled");
  const sessions = daySlots.filter(relevant);
  const unbooked = daySlots.filter((s) => !relevant(s) && s.status === "open").length;
  const connected = isGoogleCalendarConfigured();
  const href = (m: string, day?: string) => `/admin/calendar?month=${m}${day ? `&day=${day}` : ""}`;

  return (
    <AdminPage title="Calendar" intro="Appointments and off days. All times are in Indian Standard Time.">
      {moved && (() => {
        const who = moved.student.full_name || moved.student.email;
        const when = formatDateTime(moved.slot.starts_at);
        const text = `Hello ${who}, this is Kitez Career Counselling. Premalatha Ma’am is unavailable at your earlier time${moved.was ? ` (${formatDateTime(moved.was)})` : ""}, so your ${/session$/i.test(moved.slot.service.title) ? moved.slot.service.title : `${moved.slot.service.title} session`} has been moved to ${when}. We are sorry for the change. If this time doesn’t suit you, please reply and we will find another.`;
        const chat = studentWhatsApp(moved.student.phone, text);
        return (
          <section aria-labelledby="moved-heading" className="mb-8 rounded-md border-2 border-lagoon/60 bg-wash p-5">
            <h2 id="moved-heading" className="text-xl font-extrabold text-brand">Session moved. Now tell {who}.</h2>
            <p className="mt-1 text-sm leading-6">
              New time: <strong>{when}</strong>{moved.was && <> (was {formatDateTime(moved.was)})</>}. {who} also sees the new time in their dashboard.
            </p>
            <blockquote className="mt-3 max-w-3xl whitespace-pre-wrap rounded-sm border border-line bg-surface p-3 text-sm leading-6">{text}</blockquote>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {chat
                ? <a href={chat} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-sm">Send this on WhatsApp</a>
                : <span className="text-sm text-muted">No usable phone number. Copy the message and email it to {moved.student.email}.</span>}
              <Link href={href(month, selected)} scroll={false} className="text-link text-sm">Done</Link>
            </div>
          </section>
        );
      })()}

      {lookAfter.length > 0 && (
        <section aria-labelledby="attention-heading" className="mb-8 rounded-md border-2 border-danger/50 bg-danger-wash p-5">
          <h2 id="attention-heading" className="text-xl font-extrabold text-danger">
            Students to look after ({lookAfter.length})
          </h2>
          <p className="mt-1 max-w-3xl text-sm leading-6">
            {lookAfter.length === 1 ? "This student has" : "These students have"} a booked session at a time you are now not available.
            Choose a new time and move the session. The page then gives you a ready message to send them.
          </p>
          <ul className="mt-4 space-y-3">
            {lookAfter.map((b) => {
              const who = b.student.full_name || b.student.email;
              const when = formatDateTime(b.slot.starts_at);
              const ask = studentWhatsApp(
                b.student.phone,
                `Hello ${who}, this is Kitez Career Counselling. We are sorry, Premalatha Ma’am is unavailable at your booked time (${b.slot.service.title}, ${when}). Which day and time would suit you instead?`,
              );
              return (
                <li key={b.id} className="rounded-sm border border-line bg-surface p-4">
                  <div className="grid gap-4 md:grid-cols-[1fr_1.4fr] md:items-start">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-danger">Booked for</p>
                      <p className="font-bold">{when}</p>
                      <p className="text-sm">{b.slot.service.title}</p>
                      <p className="mt-1 text-sm">
                        <Link href={`/admin/students/${b.student.id}`} className="text-link">{who}</Link>
                        <span className="text-muted">{b.student.phone ? ` · ${b.student.phone}` : ` · ${b.student.email}`}</span>
                      </p>
                      {ask && (
                        <a href={ask} target="_blank" rel="noopener noreferrer" className="text-link mt-2 inline-block text-sm">
                          Not sure which time suits them? Ask on WhatsApp first
                        </a>
                      )}
                    </div>
                    <div className="rounded-sm border border-line bg-paper p-3">
                      <p className="mb-2 text-sm font-bold">Move to a new time</p>
                      <MoveSession bookingId={b.id} times={movesFor(b.slot.service_id, b.slot.id)} />
                    </div>
                  </div>
                  <details className="mt-3">
                    <summary className="py-1 text-xs text-muted underline underline-offset-4">The student can’t come at any time</summary>
                    <ActionForm action={cancelForRefund} confirm="Cancel this session?" className="mt-2 flex flex-col items-start gap-2">
                      <input type="hidden" name="bookingId" value={b.id} />
                      <SubmitButton className="btn btn-danger btn-sm">Cancel the session</SubmitButton>
                    </ActionForm>
                  </details>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="grid items-start gap-8 lg:grid-cols-[1.35fr_1fr] lg:grid-rows-[auto_1fr]">
        <section aria-labelledby="month-heading" className="panel p-3 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <Link href={href(shiftMonth(month, -1))} className="btn btn-outline btn-sm">Previous</Link>
            <h2 id="month-heading" className="text-center text-lg font-extrabold">{monthName(month)}</h2>
            <Link href={href(shiftMonth(month, 1))} className="btn btn-outline btn-sm">Next</Link>
          </div>
          <div aria-hidden className="grid grid-cols-7 gap-1 pb-1 text-center text-xs font-bold text-muted">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d}>{d}</span>)}
          </div>
          <ol className="grid grid-cols-7 gap-1">
            {monthGrid(month).map((day, index) => {
              if (!day) return <li key={`blank-${index}`} aria-hidden />;
              const list = byDay.get(day) ?? [];
              const booked = confirmed(list);
              const open = openSlots(list);
              const isOff = off.has(day) || weeklyWhole(day);
              const partOff = !isOff && (periodsByDay.has(day) || weeklyOn(day).length > 0);
              const label = [longDay(day), isOff && "off day", partOff && "unavailable for part of the day", booked > 0 && `${booked} booked`, open > 0 && `${open} open slots`, day === today && "today"]
                .filter(Boolean).join(", ");
              return (
                <li key={day}>
                  <Link
                    href={href(month, day)}
                    scroll={false}
                    aria-label={label}
                    aria-current={day === selected ? "date" : undefined}
                    className={`flex min-h-16 flex-col items-center gap-1 rounded-sm border p-1 text-center aria-[current=date]:ring-2 aria-[current=date]:ring-brand sm:min-h-[4.75rem] ${
                      isOff ? "border-danger/40 bg-danger-wash" : partOff ? "border-danger/40 bg-surface hover:bg-wash" : "border-line bg-surface hover:bg-wash"
                    } ${day < today ? "opacity-60" : ""}`}
                  >
                    <span aria-hidden className={`text-sm font-bold ${day === today ? "rounded-full bg-brand px-1.5 text-white" : ""}`}>{Number(day.slice(8))}</span>
                    {isOff && <span aria-hidden className="text-xs font-bold text-danger">Off</span>}
                    {partOff && <span aria-hidden className="text-xs font-bold text-danger">Part off</span>}
                    {booked > 0 && <span aria-hidden className="w-full rounded-sm bg-brand text-xs font-bold text-white">{booked}<span className="hidden sm:inline"> booked</span></span>}
                    {!isOff && !booked && open > 0 && <span aria-hidden className="text-xs text-lagoon">{open}<span className="hidden sm:inline"> open</span></span>}
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>
        <div className="space-y-6 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <section aria-labelledby="day-heading" className="panel p-5">
            <h2 id="day-heading" className="text-lg font-bold">{longDay(selected)}</h2>

            {weeklyOn(selected).length > 0 && (
              <Notice tone="warn" className="mt-3">
                Every {WEEKDAYS[istWeekday(selected) - 1]}:{" "}
                {weeklyOn(selected).map((r) => (r.from === "00:00" && r.to === "24:00" ? "the whole day" : `${r.from} to ${r.to}`)).join(", ")} unavailable.
                Change this under “Every week” below.
              </Notice>
            )}

            {off.has(selected) ? (
              <div className="mt-3">
                <Notice tone="warn">Marked as an off day{off.get(selected) ? `: ${off.get(selected)}` : "."}</Notice>
                <ActionForm key={`reopen-${selected}`} action={reopenDay} className="mt-3 space-y-2">
                  <input type="hidden" name="day" value={selected} />
                  <SubmitButton className="btn btn-outline btn-sm">Reopen this day</SubmitButton>
                </ActionForm>
              </div>
            ) : selected >= today && (
              <ActionForm key={`off-${selected}`} action={markDaysOff} className="mt-3 space-y-2">
                <input type="hidden" name="from" value={selected} />
                <input type="hidden" name="note" value="" />
                <SubmitButton className="btn btn-danger btn-sm">Mark this day off</SubmitButton>
              </ActionForm>
            )}

            {(periodsByDay.get(selected) ?? []).length > 0 && (
              <div className="mt-4">
                <h3 className="font-bold">Unavailable hours</h3>
                <ul className="mt-2 space-y-2">
                  {(periodsByDay.get(selected) ?? []).map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-danger/30 bg-danger-wash px-3 py-2 text-sm">
                      <span><strong>{time(p.starts_at)} to {time(p.ends_at)}</strong>{p.note && <span className="block text-muted">{p.note}</span>}</span>
                      <ActionForm action={reopenPeriod} className="">
                        <input type="hidden" name="id" value={p.id} />
                        <SubmitButton className="btn btn-outline btn-sm">Reopen</SubmitButton>
                      </ActionForm>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <h3 className="mt-6 font-bold">Appointments</h3>
            {sessions.length === 0 && <p className="mt-2 text-sm text-muted">No appointments on this day.</p>}
            {unbooked > 0 && <p className="mt-2 text-sm text-muted">{unbooked} open {unbooked === 1 ? "time has" : "times have"} no booking.</p>}
            <ul className="mt-2 space-y-3">
              {sessions.map((slot) => {
                const live = slot.bookings.filter((b) => b.status === "confirmed" || b.status === "cancelled");
                const taken = slot.bookings.filter((b) => b.status === "confirmed").length;
                return (
                  <li key={slot.id} className="rounded-sm border border-line p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-bold">{time(slot.starts_at)} to {time(slot.ends_at)}</p>
                        <p className="text-sm">{slot.service.title}</p>
                        <p className="text-sm text-muted">{taken} of {slot.capacity} booked</p>
                      </div>
                      <StatusBadge status={slot.status} />
                    </div>
                    {live.length > 0 && (
                      <ul className="mt-3 space-y-3 border-t border-line pt-3">
                        {live.map((booking) => (
                          <li key={booking.id} className="text-sm">
                            <p className="flex flex-wrap items-center gap-2">
                              <Link href={`/admin/students/${booking.student.id}`} className="text-link">{booking.student.full_name || booking.student.email}</Link>
                              <StatusBadge status={booking.status} />
                            </p>
                            <p className="break-words text-muted">{booking.student.email}{booking.student.phone && ` · ${booking.student.phone}`}</p>
                            {booking.student_note && <p className="whitespace-pre-wrap break-words">Student asked: {booking.student_note}</p>}
                            <div className="mt-2">
                              <Notes
                                notes={[...booking.notes].sort((a, b) => b.created_at.localeCompare(a.created_at))}
                                studentId={booking.student.id} bookingId={booking.id} label="Add session note"
                              />
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                    {slot.meeting_details && <p className="mt-3 whitespace-pre-wrap break-words text-sm"><span className="font-semibold">Joining details:</span> {slot.meeting_details}</p>}
                    {slot.status === "open" && slot.starts_at > nowIso && live.filter((bk) => bk.status === "confirmed").map((bk) => (
                      <details key={bk.id} className="mt-3 border-t border-line pt-2">
                        <summary className="text-link py-1 text-sm">
                          Move {live.filter((x) => x.status === "confirmed").length > 1 ? `${bk.student.full_name || "this student"}’s` : "this"} session to another time
                        </summary>
                        <div className="mt-2">
                          <MoveSession bookingId={bk.id} times={movesFor(slot.service_id, slot.id)} />
                        </div>
                      </details>
                    ))}
                  </li>
                );
              })}
            </ul>

            {busy && (
              <>
                <h3 className="mt-6 font-bold">Busy in Google Calendar</h3>
                {busy.length === 0 ? <p className="mt-2 text-sm text-muted">Nothing busy on this day.</p> : (
                  <>
                    <ul className="mt-2 space-y-1 text-sm">
                      {busy.map((b) => <li key={b.start}>{time(b.start)} to {time(b.end)}</li>)}
                    </ul>
                    <p className="mt-1 text-xs text-muted">This includes booked Kitez sessions already sent to Google.</p>
                  </>
                )}
              </>
            )}
          </section>

          <section aria-labelledby="google-heading" className="panel p-5">
            <h2 id="google-heading" className="text-lg font-bold">Google Calendar</h2>
            {!connected ? (
              <p className="mt-2 text-sm leading-6 text-muted">
                Not connected. Appointments and off days work here without it. To connect, follow “Google Calendar setup” in the project README.
              </p>
            ) : (
              <>
                <p className="mt-2 text-sm leading-6 text-muted">
                  {busy
                    ? "Connected. Booked sessions are sent to Google, and busy times there block new bookings."
                    : "The settings are filled in, but Google Calendar couldn’t be read just now. Check the key and that the calendar is shared."}
                </p>
                <ActionForm action={syncCalendarNow} className="mt-3 space-y-3">
                  <SubmitButton className="btn btn-outline btn-sm" pendingLabel="Syncing…">Sync now</SubmitButton>
                </ActionForm>
              </>
            )}
          </section>
        </div>

        <div className="space-y-6">
        <section aria-labelledby="weekly-heading" className="panel p-5">
          <h2 id="weekly-heading" className="text-lg font-bold">Every week</h2>
          <p className="mb-4 mt-1 text-sm text-muted">
            For regular breaks, like every Sunday off, or lunch from 1:00 to 2:00 pm on weekdays. It repeats until you remove it.
          </p>
          <WeeklyForm />
          {closures.rules.length > 0 && (
            <ul className="mt-6 divide-y divide-line border-y border-line">
              {closures.rules.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <span className="text-sm">
                    <strong>Every {WEEKDAYS[r.weekday - 1]}</strong>
                    {" · "}{r.from === "00:00" && r.to === "24:00" ? "whole day" : `${r.from} to ${r.to}`}
                    {r.note && <span className="block text-muted">{r.note}</span>}
                  </span>
                  <ActionForm action={removeWeekly} className="" confirm="Remove this weekly time? Those times can be booked again.">
                    <input type="hidden" name="id" value={r.id} />
                    <SubmitButton className="btn btn-outline btn-sm">Remove</SubmitButton>
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="hours-heading" className="panel p-5">
          <h2 id="hours-heading" className="text-lg font-bold">Unavailable for part of a day</h2>
          <p className="mb-4 mt-1 text-sm text-muted">
            Free on the date, but not for some hours, for example 2:00 pm to 5:00 pm. Students can’t book times that overlap these hours.
          </p>
          <ActionForm action={markTimeOff} className="grid gap-4 sm:grid-cols-2">
            <Field key={`hours-${selected}`} name="day" label="Date" type="date" min={today} defaultValue={selected >= today ? selected : today} required className="sm:col-span-2" />
            <Field name="from" label="From" type="time" step={900} required />
            <Field name="to" label="Until" type="time" step={900} required />
            <Field name="note" label="Private note (optional)" maxLength={200} className="sm:col-span-2" />
            <SubmitButton className="btn btn-danger sm:w-fit">Mark hours unavailable</SubmitButton>
          </ActionForm>
          {periods.length > 0 && (
            <>
              <h3 className="mt-7 font-bold">Coming unavailable hours</h3>
              <ul className="mt-2 max-h-72 overflow-y-auto border-t border-line">
                {periods.map((p) => (
                  <li key={p.id} className="border-b border-line py-2">
                    <Link href={href(istDay(p.starts_at).slice(0, 7), istDay(p.starts_at))} className="text-link text-sm">{longDay(istDay(p.starts_at))}</Link>
                    <span className="block text-sm">{time(p.starts_at)} to {time(p.ends_at)}{p.note && <span className="text-muted"> · {p.note}</span>}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section aria-labelledby="leave-heading" className="panel p-5">
          <h2 id="leave-heading" className="text-lg font-bold">Mark several days off</h2>
          <p className="mb-4 mt-1 text-sm text-muted">For leave or holidays.</p>
          <ActionForm action={markDaysOff} className="grid gap-4 sm:grid-cols-2">
            <Field name="from" label="First day off" type="date" min={today} required />
            <Field name="to" label="Last day off" type="date" min={today} required />
            <Field name="note" label="Private note (optional)" maxLength={200} className="sm:col-span-2" />
            <SubmitButton>Mark days off</SubmitButton>
          </ActionForm>
          {leave.length > 0 && (
            <>
              <h3 className="mt-7 font-bold">Coming off days</h3>
              <ul className="mt-2 max-h-80 overflow-y-auto border-t border-line">
                {leave.map((row) => (
                  <li key={row.day} className="border-b border-line py-2">
                    <Link href={href(row.day.slice(0, 7), row.day)} className="text-link text-sm">{longDay(row.day)}</Link>
                    {row.note && <span className="block break-words text-sm text-muted">{row.note}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
        </div>
      </div>
    </AdminPage>
  );
}
