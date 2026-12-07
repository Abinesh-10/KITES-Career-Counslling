import type { Metadata } from "next";
import Link from "next/link";
import { saveSettings } from "@/app/actions/admin";
import { saveUpiSettings } from "@/app/actions/admin-upi";
import { AdminPage } from "@/components/admin-ui";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { adminDb, must } from "@/lib/data/admin";

export const metadata: Metadata = { title: "Settings" };

export default async function Settings() {
  const db = await adminDb();
  const settings = must(await db.from("app_settings").select("completion_threshold, max_starts_per_session, hold_minutes, student_reschedule_hours").single());
  const upi = must(await db.from("app_settings").select("upi_id, upi_payee_name").single());
  return (
    <AdminPage title="Settings">
      <div className="max-w-xl">
        <ActionForm action={saveSettings}>
          <Field
            name="threshold" label="Completion threshold (%)" inputMode="numeric"
            defaultValue={Math.round(Number(settings.completion_threshold) * 100)}
            hint="Share of a video that must actually be played before one viewing is used. Applies immediately, including to unfinished viewings."
          />
          <Field
            name="maxStarts" label="Times an unfinished viewing can be reopened" inputMode="numeric"
            defaultValue={settings.max_starts_per_session}
            hint="Limits repeated reopening to avoid completing a viewing. You can reset it for an individual student."
          />
          <Field
            name="holdMinutes" label="Minutes a counselling seat is held during payment" inputMode="numeric"
            defaultValue={settings.hold_minutes}
          />
          <Field
            name="studentHours" label="Students can change their own session time up to (hours before)" inputMode="numeric"
            defaultValue={settings.student_reschedule_hours}
            hint="For example 24 means up to a day before. Each session can be moved twice this way. Enter 0 to turn this off, so students must contact you."
          />
          <SubmitButton pendingLabel="Saving…">Save settings</SubmitButton>
        </ActionForm>

        <h2 className="mb-1 mt-12 text-xl font-bold">Pay by UPI (backup)</h2>
        <p className="mb-5 text-sm leading-6 text-muted">
          Lets students pay straight to your UPI ID if online payment is down. They send you the UTR and a screenshot, and you approve each one in{" "}
          <Link href="/admin/upi" className="text-link">UPI payments</Link>. Use a business account, not a personal one. Leave the ID blank to turn this off.
        </p>
        <ActionForm action={saveUpiSettings}>
          <Field name="upiId" label="UPI ID" defaultValue={String(upi.upi_id ?? "")} placeholder="name@bank" autoComplete="off" />
          <Field name="payeeName" label="Name shown in the UPI app" defaultValue={String(upi.upi_payee_name ?? "")} hint="Students see this when they pay, so they can check they are paying the right person." />
          <SubmitButton pendingLabel="Saving…">Save UPI details</SubmitButton>
        </ActionForm>
      </div>
    </AdminPage>
  );
}
