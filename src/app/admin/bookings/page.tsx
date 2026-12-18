import type { Metadata } from "next";
import Link from "next/link";
import { cancelBooking, rescheduleBooking } from "@/app/actions/admin";
import { AdminPage, Pager, pageNumber } from "@/components/admin-ui";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { Notes } from "@/components/notes";
import { StatusBadge } from "@/components/ui";
import { adminDb, must } from "@/lib/data/admin";
import { studentWhatsApp } from "@/lib/calendar-core";
import { formatDateTime, formatPrice } from "@/lib/format";

export const metadata: Metadata = { title: "Bookings" };
const SIZE = 25;

export default async function AdminBookings({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const page = pageNumber((await searchParams).page);
  const db = await adminDb();
  const bookingResult = await db.from("counselling_bookings")
      .select("id, status, hold_expires_at, student_note, created_at, notes:counsellor_notes(id, body, booking_id, created_at, updated_at), student:profiles(id, full_name, email, phone), payments(status, amount_paise), slot:counselling_slots(id, service_id, starts_at, status, service:counselling_services(title, type))", { count: "exact" })
      .order("created_at", { ascending: false })
      .range((page - 1) * SIZE, page * SIZE - 1);
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped nested join */
  const bookings = must(bookingResult) as any[];

  return (
    <AdminPage title="Counselling bookings" intro="Cancelling a paid session puts its payment on the Revenue page under “Refund due”. Kitez then returns the money itself, by UPI or from the Razorpay dashboard.">
      {bookings.length === 0 && <p className="panel px-4 py-6 text-sm text-muted">No bookings yet.</p>}
      <ul className="space-y-3">
        {bookings.map((b) => {
          const lapsed = b.status === "held" && (!b.hold_expires_at || new Date(b.hold_expires_at) <= new Date());
          const status = lapsed ? "expired" : b.status;
          // newest successful attempt wins over earlier failed ones
          const payment = b.payments.find((p: { status: string }) => ["paid", "needs_refund", "refunded"].includes(p.status)) ?? b.payments.at(-1);
          return (
            <li key={b.id} className="panel p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-bold">{b.slot.service.title}</h2>
                  <p className="text-sm">{formatDateTime(b.slot.starts_at)}{b.slot.status === "cancelled" && <strong className="text-danger"> · slot cancelled</strong>}</p>
                  <p className="mt-1 text-sm text-muted">
                    <Link href={`/admin/students/${b.student.id}`} className="text-link">{b.student.full_name || b.student.email}</Link>
                    {" · "}{b.student.email}{b.student.phone && ` · ${b.student.phone}`}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-2 text-sm">
                  <span className="flex items-center gap-2">Booking <StatusBadge status={status} /></span>
                  {payment
                    ? <span className="flex items-center gap-2">{formatPrice(payment.amount_paise)} <StatusBadge status={payment.status} /></span>
                    : <span className="text-muted">No payment started</span>}
                </div>
              </div>
              {status === "confirmed" && b.student.phone && (() => {
                const chat = studentWhatsApp(b.student.phone, `Hello ${(b.student.full_name || "").split(" ")[0] || "there"}, this is Premalatha from Kitez Career Counselling. Your ${b.slot.service.title} is confirmed for ${formatDateTime(b.slot.starts_at)}. Please message me here if you have any questions before then.`);
                return chat && (
                  <a href={chat} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-sm mt-3">
                    Message on WhatsApp
                  </a>
                );
              })()}
              {b.student_note && <p className="mt-3 whitespace-pre-wrap break-words text-sm"><span className="font-semibold">Student asked:</span> {b.student_note}</p>}
              <div className="mt-3 max-w-2xl">
                <Notes
                  notes={[...b.notes].sort((x, y) => y.created_at.localeCompare(x.created_at))}
                  studentId={b.student.id} bookingId={b.id} label="Add session note"
                />
              </div>
              {(status === "confirmed" || status === "held") && (
                <details className="mt-3">
                  <summary className="text-link py-1 text-sm">Manage booking</summary>
                  <div className="mt-3 grid gap-5 md:grid-cols-2">
                    {status === "confirmed" && (
                      <ActionForm action={rescheduleBooking} className="space-y-3">
                        <input type="hidden" name="bookingId" value={b.id} />
                        <Field name="startsAt" label="Move to (IST)" type="datetime-local" step={900} hint="Must be an open, free time for this service." />
                        <SubmitButton className="btn btn-outline btn-sm">Reschedule</SubmitButton>
                      </ActionForm>
                    )}
                    <ActionForm action={cancelBooking} confirm="Cancel this booking? This does not refund the payment." className="flex flex-col items-start gap-2">
                      <input type="hidden" name="bookingId" value={b.id} />
                      <SubmitButton className="btn btn-danger btn-sm">Cancel booking</SubmitButton>
                    </ActionForm>
                  </div>
                </details>
              )}
            </li>
          );
        })}
      </ul>
      <Pager page={page} total={bookingResult.count ?? 0} pageSize={SIZE} href={(p) => `/admin/bookings?page=${p}`} />
    </AdminPage>
  );
}
