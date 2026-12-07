import "server-only";
import { addDays, dayStart, istDay } from "@/lib/calendar-core";
import { emailEnv, isEmailConfigured, sendEmail } from "@/lib/email";
import { publicEnv } from "@/lib/env";
import { formatDateTime, formatPrice } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Emails sent when something happens. Each runs after the response (via `after`), never throws,
 * and does nothing until email is set up. Students only get emails about their own sessions.
 */

const site = () => publicEnv.siteUrl.replace(/\/$/, "");
const sessionName = (title: string) => (/session$/i.test(title) ? title : `${title} session`);

type Booking = {
  id: string;
  student: { full_name: string; email: string; phone: string } | null;
  slot: { starts_at: string; service: { title: string } };
};

async function loadBooking(id: string) {
  const { data } = await createAdminClient().from("counselling_bookings")
    .select("id, student:profiles(full_name, email, phone), slot:counselling_slots(starts_at, service:counselling_services(title))")
    .eq("id", id).maybeSingle();
  return data as unknown as Booking | null;
}

const safely = async (label: string, work: () => Promise<unknown>) => {
  if (!isEmailConfigured()) return;
  try {
    await work();
  } catch (error) {
    console.error(`Email (${label}) failed:`, error instanceof Error ? error.message : error);
  }
};

export const notifyNewEnquiry = (e: { reference: string; parentName: string; studentName: string; level: string; area: string; phone: string; contactMethod: string }) =>
  safely("new enquiry", () => sendEmail({
    to: emailEnv.admin,
    subject: `New enquiry from ${e.parentName}`,
    heading: "A new counselling enquiry",
    lines: [
      `${e.parentName} wrote about ${e.studentName} (${e.level}).`,
      `Guidance needed: ${e.area}.`,
      `Phone: ${e.phone}. They prefer ${e.contactMethod === "whatsapp" ? "WhatsApp" : "a phone call"}.`,
      `Reference ${e.reference}.`,
    ],
    button: { label: "Open enquiries", href: `${site()}/admin/enquiries?status=new` },
  }));

/** A student paid by UPI and is waiting: the counsellor has to check the money and approve it. */
export const notifyUpiClaim = (c: { student: string; item: string; amountPaise: number; utr: string }) =>
  safely("upi claim", () => sendEmail({
    to: emailEnv.admin,
    subject: `UPI payment to check: ${formatPrice(c.amountPaise)} from ${c.student}`,
    heading: "A UPI payment is waiting to be checked",
    lines: [
      `${c.student} says they paid ${formatPrice(c.amountPaise)} for ${c.item}.`,
      `UTR: ${c.utr}. Check it in your bank or UPI app before approving. Nothing is unlocked until you do.`,
    ],
    button: { label: "Open UPI payments", href: `${site()}/admin/upi` },
  }));

/** After a payment is verified: tells the student and the counsellor, once, however many times it is called. */
export const notifyBookingConfirmed = (column: "razorpay_order_id" | "razorpay_payment_id", value: string) =>
  safely("booking confirmed", async () => {
    const db = createAdminClient();
    const { data: payment } = await db.from("payments").select("booking_id").eq(column, value).maybeSingle();
    if (!payment?.booking_id) return;
    // claim the email first, so the webhook and the browser can't both send it
    const { data: claimed } = await db.from("counselling_bookings")
      .update({ confirmation_sent_at: new Date().toISOString() })
      .eq("id", payment.booking_id).eq("status", "confirmed").is("confirmation_sent_at", null).select("id");
    if (!claimed?.length) return;
    const b = await loadBooking(payment.booking_id);
    if (!b) return;
    const when = formatDateTime(b.slot.starts_at);
    const who = b.student?.full_name || "there";
    await Promise.all([
      sendEmail({
        to: b.student?.email ?? "",
        subject: `Your KITES session is booked: ${when}`,
        heading: "Your session is booked",
        lines: [
          `Hello ${who},`,
          `Your ${sessionName(b.slot.service.title)} with Premalatha Ma’am is confirmed for ${when}.`,
          "Joining or venue details will appear in your dashboard. We will remind you the day before.",
        ],
        button: { label: "View my booking", href: `${site()}/dashboard/bookings` },
      }),
      sendEmail({
        to: emailEnv.admin,
        subject: `New booking: ${b.student?.full_name || b.student?.email}, ${when}`,
        heading: "A new session was booked",
        lines: [`${b.student?.full_name || b.student?.email} booked ${sessionName(b.slot.service.title)} for ${when}.`, b.student?.phone ? `Phone: ${b.student.phone}.` : ""].filter(Boolean),
        button: { label: "Open the calendar", href: `${site()}/admin/calendar?month=${istDay(b.slot.starts_at).slice(0, 7)}&day=${istDay(b.slot.starts_at)}` },
      }),
    ]);
  });

/** After a session moves. KITES moving it tells the student; a student moving it tells the counsellor. */
export const notifySessionMoved = (bookingId: string, previousStart: string | null, by: "kites" | "student") =>
  safely("session moved", async () => {
    const b = await loadBooking(bookingId);
    if (!b) return;
    const when = formatDateTime(b.slot.starts_at);
    const was = previousStart ? formatDateTime(previousStart) : null;
    if (by === "kites") {
      await sendEmail({
        to: b.student?.email ?? "",
        subject: `Your KITES session has a new time: ${when}`,
        heading: "Your session has a new time",
        lines: [
          `Hello ${b.student?.full_name || "there"},`,
          `Premalatha Ma’am is unavailable at your earlier time${was ? ` (${was})` : ""}, so your ${sessionName(b.slot.service.title)} has been moved to ${when}.`,
          "We are sorry for the change. If this time doesn’t suit you, reply to this email or contact us and we will find another.",
        ],
        button: { label: "View my booking", href: `${site()}/dashboard/bookings` },
      });
    } else {
      await sendEmail({
        to: emailEnv.admin,
        subject: `${b.student?.full_name || "A student"} moved their session to ${when}`,
        heading: "A student changed their session time",
        lines: [`${b.student?.full_name || b.student?.email} moved ${sessionName(b.slot.service.title)}${was ? ` from ${was}` : ""} to ${when}.`],
        button: { label: "Open the calendar", href: `${site()}/admin/calendar?month=${istDay(b.slot.starts_at).slice(0, 7)}&day=${istDay(b.slot.starts_at)}` },
      });
    }
  });

/** A student asked for a time that isn't listed: the counsellor decides. */
export const notifyTimeRequested = (r: { student: string; service: string; startsAt: string; note: string }) =>
  safely("time requested", () => sendEmail({
    to: emailEnv.admin,
    subject: `Time request: ${r.student}, ${formatDateTime(r.startsAt)}`,
    heading: "A student asked for another time",
    lines: [
      `${r.student} would like ${sessionName(r.service)} on ${formatDateTime(r.startsAt)}.`,
      r.note ? `They wrote: ${r.note}` : "",
      "Nothing is booked. Approve it if the time suits you, or decline it.",
    ].filter(Boolean),
    button: { label: "Open time requests", href: `${site()}/admin/requests` },
  }));

/** The counsellor answered a request. An approval tells the student to pay to confirm. */
export const notifyTimeDecision = (requestId: string) =>
  safely("time request decision", async () => {
    const { data } = await createAdminClient().from("time_requests")
      .select("status, starts_at, admin_reply, student:profiles(full_name, email), service:counselling_services(title)")
      .eq("id", requestId).maybeSingle();
    const r = data as unknown as { status: string; starts_at: string; admin_reply: string; student: { full_name: string; email: string } | null; service: { title: string } } | null;
    if (!r?.student?.email) return;
    const when = formatDateTime(r.starts_at);
    const hello = `Hello ${r.student.full_name || "there"},`;
    if (r.status === "approved") {
      await sendEmail({
        to: r.student.email,
        subject: `Approved: your KITES session on ${when}`,
        heading: "Your requested time is approved",
        lines: [
          hello,
          `Premalatha Ma’am has approved your request for a ${sessionName(r.service.title)} on ${when}.`,
          "The time is kept for you for 48 hours. It is confirmed once you pay, from My bookings.",
          r.admin_reply ? `Message from KITES: ${r.admin_reply}` : "",
        ].filter(Boolean),
        button: { label: "Pay and confirm", href: `${site()}/dashboard/bookings` },
      });
    } else if (r.status === "declined") {
      await sendEmail({
        to: r.student.email,
        subject: "About your KITES time request",
        heading: "We couldn’t do that time",
        lines: [
          hello,
          `We are sorry: we can’t offer a ${sessionName(r.service.title)} on ${when}.`,
          r.admin_reply ? `Message from KITES: ${r.admin_reply}` : "",
          "You are welcome to choose one of the listed times, or ask for another.",
        ].filter(Boolean),
        button: { label: "See available times", href: `${site()}/counselling` },
      });
    }
  });

export const notifySessionCancelled = (bookingId: string) =>
  safely("session cancelled", async () => {
    const b = await loadBooking(bookingId);
    if (!b) return;
    await sendEmail({
      to: b.student?.email ?? "",
      subject: "Your KITES session has been cancelled",
      heading: "Your session has been cancelled",
      lines: [
        `Hello ${b.student?.full_name || "there"},`,
        `We are sorry: your ${sessionName(b.slot.service.title)} on ${formatDateTime(b.slot.starts_at)} has been cancelled.`,
        "KITES will contact you about what happens next. You are welcome to book another time.",
      ],
      button: { label: "Book another time", href: `${site()}/counselling` },
    });
  });

/** Reminds students of tomorrow's sessions. Safe to run more than once a day. */
export async function sendReminders() {
  if (!isEmailConfigured()) return { sent: 0, skipped: "Email is not set up." };
  const db = createAdminClient();
  const tomorrow = addDays(istDay(new Date()), 1);
  const { data, error } = await db.from("counselling_bookings")
    .select("id, slot:counselling_slots!inner(starts_at, status)")
    .eq("status", "confirmed").is("reminder_sent_at", null).eq("slot.status", "open")
    .gte("slot.starts_at", dayStart(tomorrow).toISOString()).lt("slot.starts_at", dayStart(addDays(tomorrow, 1)).toISOString())
    .limit(300);
  if (error) throw new Error(error.message);
  let sent = 0;
  for (const row of data) {
    const { data: claimed } = await db.from("counselling_bookings")
      .update({ reminder_sent_at: new Date().toISOString() }).eq("id", row.id).is("reminder_sent_at", null).select("id");
    if (!claimed?.length) continue;
    const b = await loadBooking(row.id);
    if (!b) continue;
    const ok = await sendEmail({
      to: b.student?.email ?? "",
      subject: `Reminder: your KITES session tomorrow at ${formatDateTime(b.slot.starts_at).replace(/^.*?, \d{4}, /, "")}`,
      heading: "See you tomorrow",
      lines: [
        `Hello ${b.student?.full_name || "there"},`,
        `This is a reminder of your ${sessionName(b.slot.service.title)} with Premalatha Ma’am on ${formatDateTime(b.slot.starts_at)}.`,
        "Joining or venue details are in your dashboard. If you can’t make it, please let us know.",
      ],
      button: { label: "View my booking", href: `${site()}/dashboard/bookings` },
    });
    if (ok) sent += 1;
  }
  return { sent };
}
