import type { Metadata } from "next";
import Link from "next/link";
import { studentMoveSession } from "@/app/actions/student";
import { cancelTimeRequest } from "@/app/actions/time-requests";
import { ApprovedPayment } from "@/components/approved-payment";
import { ActionForm, SubmitButton } from "@/components/form";
import { MoveSession } from "@/components/move-session";
import { EmptyState, PageHeader, StatusBadge } from "@/components/ui";
import { STUDENT_MOVE_LIMIT } from "@/lib/calendar-core";
import { listServices } from "@/lib/data/counselling";
import { requireUser } from "@/lib/auth";
import { getBookings, getTimeRequests } from "@/lib/data/student";
import { getUpiSettings } from "@/lib/data/upi";
import { isAdminDbConfigured, isRazorpayConfigured } from "@/lib/env.server";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "My counselling bookings" };

export default async function BookingsPage() {
  const viewer = await requireUser("/dashboard/bookings");
  const admin = createAdminClient();
  const [allBookings, requests, upi, { services }, settings, moves] = await Promise.all([
    getBookings(viewer.id),
    getTimeRequests(viewer.id),
    getUpiSettings(),
    listServices(),
    admin.from("app_settings").select("student_reschedule_hours").single(),
    // students can't read this column themselves, so the server reads it for their own bookings only
    admin.from("counselling_bookings").select("id, student_reschedules").eq("user_id", viewer.id),
  ]);
  const paymentsReady = isRazorpayConfigured() && isAdminDbConfigured();
  // an approved time that still needs paying is shown with its request, not twice
  const waitingForPayment = new Set(requests.filter((r) => r.payable && r.slotId).map((r) => r.slotId as string));
  const bookings = allBookings.filter((b) => !(b.status === "held" && waitingForPayment.has(b.slotId)));
  const movesMade = new Map((moves.data ?? []).map((m) => [m.id as string, m.student_reschedules as number]));
  // 0 means students can't move sessions themselves
  const hours: number = settings.data?.student_reschedule_hours ?? 0;
  const freeFor = (serviceId: string, current: string) =>
    (services.find((s) => s.id === serviceId)?.slots ?? [])
      .filter((slot) => slot.seatsLeft > 0 && slot.id !== current)
      .map((slot) => ({ id: slot.id, startsAt: slot.startsAt }));
  const canMove = (startsAt: string) => hours > 0 && new Date(startsAt).getTime() - Date.now() >= hours * 3_600_000;

  return (
    <>
      <PageHeader
        title="My bookings"
        intro={hours > 0
          ? `A booking is confirmed only after its payment is verified. You can change a session’s time up to ${hours} hours before it starts. To cancel, contact KITES.`
          : "A booking is confirmed only after its payment is verified. To cancel or change a time, contact KITES."}
        actions={<Link href="/counselling" className="btn btn-accent">Book a session</Link>}
      />
      <div className="container-page py-10">
        {requests.length > 0 && (
          <section aria-labelledby="requests-heading" className="mb-8">
            <h2 id="requests-heading" className="font-display text-xl font-extrabold text-brand">Times you asked for</h2>
            <p className="mt-1 text-sm text-muted">These are not booked yet. KITES looks at each one and tells you by email.</p>
            <ul className="panel mt-4">
              {requests.map((r) => (
                <li key={r.id} className="border-b border-line p-5 last:border-b-0">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-muted">One-to-one session · requested time</p>
                      <h3 className="mt-1 text-lg font-bold">{r.title}</h3>
                      <p className="mt-1 text-sm">{formatDateTime(r.startsAt)}</p>
                    </div>
                    <StatusBadge status={r.status === "pending" ? "awaiting" : r.status} />
                  </div>
                  {r.note && <p className="mt-3 break-words text-sm text-muted"><span className="font-semibold text-ink">Your note:</span> {r.note}</p>}
                  {r.reply && <p className="mt-3 break-words text-sm"><span className="font-semibold text-brand">From KITES:</span> {r.reply}</p>}
                  {r.status === "pending" && (
                    <ActionForm action={cancelTimeRequest} confirm="Cancel this request?" className="mt-4">
                      <input type="hidden" name="id" value={r.id} />
                      <SubmitButton className="btn btn-outline btn-sm">Cancel request</SubmitButton>
                    </ActionForm>
                  )}
                  {r.status === "approved" && r.slotId && (
                    <div className="mt-4 space-y-3">
                      <p className="text-sm font-semibold text-lagoon">Approved. This time is held for you{r.holdUntil ? ` until ${formatDateTime(r.holdUntil)}` : ""}. It is confirmed once you pay.</p>
                      {r.payable
                        ? <ApprovedPayment slotId={r.slotId} pricePaise={r.pricePaise} paymentsReady={paymentsReady} upiReady={Boolean(upi)} />
                        : <p className="text-sm text-muted">This time has passed. Please ask for another.</p>}
                    </div>
                  )}
                  {r.status === "declined" && (
                    <p className="mt-3 text-sm text-muted">You can pick a listed time or ask for another on the <Link href="/counselling" className="text-link">Counselling page</Link>.</p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        {bookings.length === 0 ? (
          <EmptyState title="No counselling bookings yet">Booked sessions and any joining details will appear here.</EmptyState>
        ) : (
          <ul className="panel">
            {bookings.map((b) => (
              <li key={b.id} className="border-b border-line p-5 last:border-b-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-muted">
                      {b.type === "group" ? "Group session" : "One-to-one session"}
                    </p>
                    <h2 className="mt-1 text-lg font-bold">{b.title}</h2>
                    <p className="mt-1 text-sm">{formatDateTime(b.startsAt)}</p>
                  </div>
                  <StatusBadge status={b.slotCancelled ? "cancelled" : b.status} />
                </div>
                {b.status === "confirmed" && !b.slotCancelled && (
                  <div className="mt-4 border-l-2 border-turquoise pl-4 text-sm">
                    <p className="font-semibold">Joining details</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-muted">
                      {b.meetingDetails || "KITES will share joining or venue details here."}
                    </p>
                  </div>
                )}
                {b.note && <p className="mt-3 break-words text-sm text-muted"><span className="font-semibold text-ink">Your note:</span> {b.note}</p>}
                {b.status === "confirmed" && !b.slotCancelled && hours > 0 && new Date(b.startsAt).getTime() > Date.now() && (
                  (movesMade.get(b.id) ?? 0) >= STUDENT_MOVE_LIMIT ? (
                    <p className="mt-4 text-sm text-muted">You have already changed this session’s time. To change it again, contact KITES.</p>
                  ) : canMove(b.startsAt) ? (
                    <details className="mt-4">
                      <summary className="text-link py-1 text-sm font-semibold">Change the time</summary>
                      <div className="mt-3 max-w-md rounded-sm border border-line bg-paper p-4">
                        <MoveSession
                          bookingId={b.id}
                          times={freeFor(b.serviceId, b.slotId)}
                          action={studentMoveSession}
                          label="Move to this time"
                          empty="There are no other free times right now. Please contact KITES."
                        />
                      </div>
                    </details>
                  ) : (
                    <p className="mt-4 text-sm text-muted">It’s less than {hours} hours to your session, so the time can’t be changed here. Please contact KITES.</p>
                  )
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
