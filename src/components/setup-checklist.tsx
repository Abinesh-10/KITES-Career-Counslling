import { Check, Circle } from "lucide-react";
import Link from "next/link";
import { isEmailConfigured } from "@/lib/email";
import { isBunnyConfigured, isGoogleCalendarConfigured, isRazorpayConfigured } from "@/lib/env.server";
import { adminDb, must } from "@/lib/data/admin";
import { getUpiSettings } from "@/lib/data/upi";

type Step = { done: boolean; title: string; next: string; href?: string; optional?: boolean };

/** What still stands between this site and its first booking or sale. */
export async function SetupChecklist() {
  const db = await adminDb();
  const [services, openTimes, videos, upi] = await Promise.all([
    db.from("counselling_services").select("id").eq("type", "individual").eq("is_active", true).order("created_at").limit(1),
    // seats left already allows for off days and bookings
    db.rpc("upcoming_slots").limit(1000),
    db.from("videos").select("id", { count: "exact", head: true }).eq("is_published", true),
    getUpiSettings(),
  ]);
  if (videos.error) throw new Error("Could not check the videos.");
  const service = must(services)[0];
  const bookable = (must(openTimes) as { seats_left: number }[]).some((slot) => slot.seats_left > 0);

  const steps: Step[] = [
    {
      done: Boolean(service), title: "Create the one-to-one counselling service",
      next: "Set its fee. Sessions are 15 minutes by default.", href: "/admin/counselling",
    },
    {
      done: bookable, title: "Open counselling timings",
      next: "Open the service, then use the “Add times” tab.",
      href: service ? `/admin/counselling/${service.id}` : "/admin/counselling",
    },
    {
      done: isRazorpayConfigured() || Boolean(upi), title: "Turn on a way to pay",
      next: "Students can’t pay or complete a booking until this is done. Add a UPI ID in Settings, or connect Razorpay (see the README).",
      href: "/admin/settings",
    },
    { done: isBunnyConfigured(), title: "Connect Bunny Stream", next: "Needed to upload and play videos. See the README." },
    { done: Boolean(videos.count), title: "Publish a video", next: "Programmes stays empty until then.", href: "/admin/videos" },
    {
      done: isGoogleCalendarConfigured(), title: "Connect Google Calendar", optional: true,
      next: "Off days and appointments work without it.",
    },
    {
      done: isEmailConfigured(), title: "Turn on email notifications", optional: true,
      next: "Emails you about new enquiries and bookings, and sends students confirmations and reminders. See the README.",
    },
  ];
  const remaining = steps.filter((s) => !s.done && !s.optional).length;
  if (!remaining) return null;

  return (
    <details className="panel mb-8 p-5" open={!service || !bookable}>
      <summary className="cursor-pointer text-lg font-bold">
        Setup: {remaining} {remaining === 1 ? "step" : "steps"} left
      </summary>
      <ul className="mt-3 grid gap-x-8 sm:grid-cols-2">
        {steps.map((step) => (
          <li key={step.title} className="flex gap-3 border-t border-line py-3 text-sm">
            {step.done
              ? <Check aria-hidden size={18} className="mt-0.5 shrink-0 text-lagoon" />
              : <Circle aria-hidden size={18} className="mt-0.5 shrink-0 text-line-strong" />}
            <span>
              <span className={`font-bold ${step.done ? "text-muted" : "text-ink"}`}>
                {step.href && !step.done ? <Link href={step.href} className="text-link">{step.title}</Link> : step.title}
              </span>
              <span className="sr-only">{step.done ? " (done)" : " (not done)"}</span>
              {step.optional && <span className="text-muted"> · optional</span>}
              {!step.done && <span className="block leading-6 text-muted">{step.next}</span>}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
