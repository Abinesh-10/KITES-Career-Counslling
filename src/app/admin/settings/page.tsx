import type { Metadata } from "next";
import { saveSettings } from "@/app/actions/admin";
import { AdminPage } from "@/components/admin-ui";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { adminDb, must } from "@/lib/data/admin";

export const metadata: Metadata = { title: "Settings" };

export default async function Settings() {
  const db = await adminDb();
  const settings = must(await db.from("app_settings").select("completion_threshold, max_starts_per_session, hold_minutes, student_reschedule_hours").single());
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
      </div>
    </AdminPage>
  );
}
