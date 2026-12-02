import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createSlot } from "@/app/actions/admin";
import { AddTimesForm } from "@/components/add-times-form";
import { AdminPage } from "@/components/admin-ui";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { ServiceForm } from "@/components/service-form";
import { SlotBoard, type SlotRow } from "@/components/slot-board";
import { allRows } from "@/lib/all-rows";
import { addDays, istDay } from "@/lib/calendar-core";
import { adminDb } from "@/lib/data/admin";
import { formatPrice } from "@/lib/format";
import { uuidField } from "@/lib/forms";

export const metadata: Metadata = { title: "Counselling service" };

const VIEWS = [
  { id: "timings", label: "Timings" },
  { id: "add", label: "Add times" },
  { id: "details", label: "Details" },
] as const;

export default async function AdminService({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ view?: string; day?: string; time?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  if (!uuidField.safeParse(id).success) notFound();
  const view = VIEWS.find((v) => v.id === query.view)?.id ?? "timings";
  const db = await adminDb();
  const { data: service, error } = await db.from("counselling_services").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error("Could not load the service.");
  if (!service) notFound();
  const group = service.type === "group";

  let slots: SlotRow[] = [];
  if (view === "timings") {
    const now = new Date().toISOString();
    const result = await allRows<SlotRow>((from, to) => db.from("counselling_slots")
      .select("id, starts_at, capacity, status, meeting_details, bookings:counselling_bookings(status, hold_expires_at, student:profiles(id, full_name, email))")
      .eq("service_id", id).gte("ends_at", now).order("starts_at").range(from, to)
      .overrideTypes<SlotRow[], { merge: false }>());
    if (result.error) throw new Error("Could not load the timings.");
    slots = result.data;
  }

  const today = istDay(new Date());
  const tomorrow = addDays(today, 1);
  const base = `/admin/counselling/${id}`;

  return (
    <AdminPage
      title={service.title}
      intro={`${group ? "Group" : "One-to-one"} · ${service.duration_minutes} minutes · ${formatPrice(service.price_paise)}${service.is_active ? "" : " · hidden from the website"}`}
      actions={<Link href="/admin/counselling" className="btn btn-outline btn-sm">All services</Link>}
    >
      <nav aria-label="Service sections" className="-mt-3 mb-6">
        <ul className="grid grid-cols-3 gap-1 rounded-md border border-line bg-surface p-1 sm:inline-grid">
          {VIEWS.map((v) => (
            <li key={v.id}>
              <Link
                href={v.id === "timings" ? base : `${base}?view=${v.id}`}
                aria-current={v.id === view ? "page" : undefined}
                className="flex min-h-11 items-center justify-center rounded-sm px-4 text-center text-sm font-bold text-brand hover:bg-wash aria-[current=page]:bg-brand aria-[current=page]:text-white sm:px-7"
              >
                {v.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="max-w-4xl">
        {view === "timings" && <SlotBoard serviceId={service.id} slots={slots} day={query.day} time={query.time} />}

        {view === "add" && (
          <div className={group ? "max-w-2xl" : "grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]"}>
            {!group && (
              <section aria-labelledby="many-heading" className="panel p-5 sm:p-7">
                <h2 id="many-heading" className="text-xl font-extrabold">Add many times</h2>
                <p className="mb-6 mt-1 text-sm text-muted">
                  Back-to-back {service.duration_minutes}-minute times, on as many days as you choose.
                </p>
                <AddTimesForm serviceId={service.id} minutes={service.duration_minutes} today={today} tomorrow={tomorrow} />
              </section>
            )}

            <section aria-labelledby="one-heading" className="panel p-5 sm:p-7">
              <h2 id="one-heading" className="text-xl font-extrabold">{group ? "Add a group date" : "Add a single time"}</h2>
              {!group && <p className="mt-1 text-sm text-muted">For one extra time outside your usual hours.</p>}
              <ActionForm action={createSlot} className="mt-5 space-y-4">
                <input type="hidden" name="serviceId" value={service.id} />
                <Field name="startsAt" label="Date and start time (IST)" type="datetime-local" required />
                {group && <Field name="capacity" label="Seats" inputMode="numeric" defaultValue={service.default_capacity} />}
                <Field name="meetingDetails" label="Joining or venue details (optional)" as="textarea" maxLength={2000} hint="Shown only to students with a confirmed booking. No meeting links are created automatically." />
                <SubmitButton className={group ? "btn btn-primary" : "btn btn-outline"} pendingLabel="Adding…">{group ? "Add date" : "Add this time"}</SubmitButton>
              </ActionForm>
              <p className="mt-5 border-t border-line pt-4 text-sm"><Link href={base} className="text-link">See the timings</Link></p>
            </section>
          </div>
        )}

        {view === "details" && (
          <div className="panel max-w-2xl p-5 sm:p-7">
            <ServiceForm
              service={{
                id: service.id, type: service.type, category: service.category, title: service.title, description: service.description,
                pricePaise: service.price_paise, durationMinutes: service.duration_minutes,
                capacity: service.default_capacity, isActive: service.is_active,
              }}
            />
          </div>
        )}
      </div>
    </AdminPage>
  );
}
