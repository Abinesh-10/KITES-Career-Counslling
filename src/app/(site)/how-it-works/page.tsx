import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { getViewer } from "@/lib/auth";

export const metadata: Metadata = { title: "How viewing works", alternates: { canonical: "/how-it-works" } };

const RULES = [
  ["What you get", "Each video you buy includes two complete viewings. Your access has no expiry date."],
  ["When a viewing is used", "A viewing counts only after you have actually played most of the video. Skipping ahead does not count as watching."],
  ["Pausing and resuming", "Pause, close the tab or switch off your device. Your place is saved, and resuming the same viewing does not use another one."],
  ["Refreshing and poor connections", "Refreshing the page or losing your connection does not use a viewing. If progress can’t be saved, playback pauses until you reconnect."],
  ["One device at a time", "A viewing can play in one place at once. If you start it somewhere else, the earlier player stops."],
  ["Reopening limit", "An unfinished viewing can be reopened many times, but not without limit. If you reach the limit, contact Kitez."],
  ["After both viewings", "Playback is closed for that purchase. Kitez can enable another purchase if appropriate."],
  ["Payments", "Payments are processed by Razorpay, or paid by UPI straight to Kitez if online payment is unavailable. Content and counselling seats are confirmed only after the payment is verified. We never receive or store your card details."],
];

export default async function HowItWorksPage() {
  const viewer = await getViewer();
  return (
    <>
      <PageHeader title="How viewing works" intro="The rules are the same for every video programme." />
      <div className="container-page py-12">
        <dl className="max-w-3xl border-t border-line-strong">
          {RULES.map(([term, detail]) => (
            <div key={term} className="grid gap-2 border-b border-line py-6 sm:grid-cols-[14rem_1fr] sm:gap-8">
              <dt className="font-display font-bold text-brand">{term}</dt>
              <dd className="text-sm leading-7 text-muted">{detail}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="/programmes" className="btn btn-primary">Browse programmes</Link>
          {!viewer && <Link href="/register" className="btn btn-outline">Create an account</Link>}
        </div>
      </div>
    </>
  );
}
