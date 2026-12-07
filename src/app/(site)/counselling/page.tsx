import { ArrowDown, Check, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BookingPicker } from "@/components/booking-picker";
import { InView } from "@/components/in-view";
import { InteractiveScale } from "@/components/interactive-scale";
import { KiteFlock } from "@/components/kite-flock";
import { Notice } from "@/components/ui";
import { getViewer } from "@/lib/auth";
import { listServices, type Service } from "@/lib/data/counselling";
import { getOffDays } from "@/lib/data/availability";
import { getUpiSettings } from "@/lib/data/upi";
import { isAdminDbConfigured, isRazorpayConfigured } from "@/lib/env.server";
import { formatPrice } from "@/lib/format";

export const metadata: Metadata = {
  title: "Career counselling and admission guidance",
  description: "One-to-one and group career counselling, admission guidance, and aptitude assessment with KITES.",
  alternates: { canonical: "/counselling" },
};

/** Each service has its own mark: one kite, a flock, or a measuring scale. */
const Scale = ({ className = "" }: { className?: string }) => (
  <svg aria-hidden viewBox="0 0 200 40" className={className}>
    {Array.from({ length: 41 }, (_, i) => (
      <rect key={i} className="motion-tick" style={{ animationDelay: `${i * 22}ms` }} x={i * 4.9} y={i % 10 === 0 ? 4 : i % 5 === 0 ? 12 : 20} width="1.6" height={i % 10 === 0 ? 30 : i % 5 === 0 ? 22 : 14} fill="currentColor" />
    ))}
    <path className="motion-marker" d="M122 0l6 9h-12Z" fill="#f26b5b" />
  </svg>
);

const delay = (seconds: number) => ({ "--delay": `${seconds}s` }) as React.CSSProperties;

const CHOICES = [
  { href: "#individual", ask: "“I want to talk about my own situation.”", name: "One-to-One Counselling", mark: <KiteFlock count={1} /> },
  { href: "#group", ask: "“I’m past Class 10 and happy to learn with others.”", name: "Group Counselling", mark: <KiteFlock count={5} size="small" /> },
  { href: "#assessment", ask: "“First, I want to understand my aptitudes.”", name: "Aptitude Assessment", mark: <Scale className="h-10 w-36 text-brand" /> },
];

const ADMISSION_STEPS = [
  ["Shortlist Courses", "Relate subjects and interests to courses worth researching."],
  ["Check Eligibility", "Know which conditions apply and where the official rules are published."],
  ["Plan Applications", "Keep track of the examinations, forms and documents involved."],
  ["Compare Colleges", "Decide what matters to your family before comparing institutions."],
];

type BlockProps = { services: Service[]; signedIn: boolean; paymentsReady: boolean; upiReady: boolean; offDays: string[]; enquiryLabel: string };

/** Bookable services of one kind, always on a white sheet for readability. */
function Bookings({ services, signedIn, paymentsReady, upiReady, offDays, enquiryLabel }: BlockProps) {
  if (!services.length) {
    return (
      <div className="rounded-md bg-surface p-6 text-ink sm:p-8">
        <p className="font-display text-xl font-extrabold text-brand">Dates aren’t open yet</p>
        <p className="mt-2 leading-7 text-muted">Fees and available times will appear here. You can ask about them now.</p>
        <Link href="/contact#enquiry" className="btn btn-primary mt-5">{enquiryLabel}</Link>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {services.map((service) => (
        <article key={service.id} className="rounded-md bg-surface p-5 text-ink sm:p-7">
          <h3 className="text-xl font-extrabold">{service.title}</h3>
          <p className="mt-1 font-bold text-lagoon">{formatPrice(service.pricePaise)} · {service.durationMinutes} minutes</p>
          <p className="mb-5 mt-3 whitespace-pre-line break-words text-sm leading-7 text-muted">{service.description}</p>
          <BookingPicker service={service} signedIn={signedIn} paymentsReady={paymentsReady} upiReady={upiReady} offDays={offDays} />
        </article>
      ))}
    </div>
  );
}

export default async function CounsellingPage() {
  const [viewer, catalogue, upi, offDays] = await Promise.all([getViewer(), listServices(), getUpiSettings(), getOffDays()]);
  const shared = {
    signedIn: Boolean(viewer),
    paymentsReady: isRazorpayConfigured() && isAdminDbConfigured(),
    // paying straight to the counsellor's UPI ID, checked by hand
    upiReady: Boolean(upi),
    // whole days KITES is closed, so "ask for another time" can say so before the request is sent
    offDays,
  };
  const counselling = catalogue.services.filter((s) => s.category === "counselling");
  const groups = counselling.filter((s) => s.type === "group");

  return (
    <div className="overflow-x-clip">
      <header className="bg-sand">
        <div className="container-page py-12 sm:py-16">
          <h1 className="max-w-3xl text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-6xl">Counselling Options</h1>
          <p className="mt-5 max-w-xl text-lg leading-8 text-ink/80">
            Choose one-to-one counselling, group counselling or an aptitude assessment. All times are in Indian Standard Time.
          </p>
          <nav aria-label="Choose a service" className="mt-10 border-t-2 border-brand">
            {CHOICES.map((choice) => (
              <div key={choice.href} className="group relative grid items-center gap-3 border-b border-brand/25 py-5 md:grid-cols-[10rem_1fr_auto] md:gap-8">
                <div className="w-fit">{choice.mark}</div>
                <a href={choice.href} className="after:absolute after:inset-0">
                  <span className="block font-display text-xl font-extrabold leading-snug text-brand group-hover:text-lagoon sm:text-2xl">{choice.name}</span>
                  <span className="mt-1 block text-sm text-muted">{choice.ask}</span>
                </a>
                <ArrowDown aria-hidden size={24} className="hidden text-brand transition-transform group-hover:translate-y-1.5 md:block" />
              </div>
            ))}
          </nav>
        </div>
      </header>

      {catalogue.error && <div className="container-page pt-6"><Notice tone="error">Sessions couldn’t be loaded. Please refresh in a moment.</Notice></div>}

      {/* One-to-one: one conversation, laid out as what goes in and what comes out */}
      <section id="individual" aria-labelledby="individual-heading" className="scroll-mt-20 bg-brand text-white">
        <div className="container-page py-16 sm:py-24">
          <InView className="w-fit"><KiteFlock count={1} onDark /></InView>
          <h2 id="individual-heading" className="mt-5 max-w-2xl text-4xl font-extrabold leading-tight text-white sm:text-5xl">
            One-to-One Counselling
          </h2>
          <p className="mt-5 max-w-xl text-lg leading-8 text-white/85">A private session about your own situation. Parents are welcome in the conversation.</p>
          <InView className="mt-10 grid gap-4 md:grid-cols-2">
            <div className="motion-step rounded-[18px_18px_18px_2px] bg-paper p-6 text-ink" style={delay(0)}>
              <h3 className="text-lg font-extrabold">What You Bring</h3>
              <p className="mt-2 leading-7">Your subjects and marks so far, what you enjoy and what you don’t, and your family’s questions.</p>
            </div>
            <div className="motion-step rounded-[18px_18px_2px_18px] bg-turquoise p-6 text-brand-dark" style={delay(0.45)}>
              <h3 className="text-lg font-extrabold text-brand-dark">What We Work On Together</h3>
              <p className="mt-2 leading-7">Which options deserve a closer look, what to find out about them, and what to do next.</p>
            </div>
          </InView>

          <div className="mt-8">
            <Bookings {...shared} services={counselling.filter((s) => s.type === "individual")} enquiryLabel="Ask about one-to-one" />
          </div>

          <div id="admissions" className="mt-16 scroll-mt-24 border-t border-white/25 pt-12">
            <h3 className="text-2xl font-extrabold text-white">Courses, Colleges and Admission Guidance</h3>
            <p className="mt-2 max-w-2xl leading-7 text-white/80">
              Admission questions are part of counselling. Rules change every year, so always confirm them with the official source.
            </p>
            <InView>
            <ol className="relative mt-10 grid gap-8 md:grid-cols-4">
              <span aria-hidden className="motion-line absolute bottom-3 left-[0.6rem] top-3 w-0.5 bg-gold md:bottom-auto md:left-3 md:right-3 md:top-[0.6rem] md:h-0.5 md:w-auto" />
              {ADMISSION_STEPS.map(([title, detail], index) => (
                <li key={title} className="motion-step group relative pl-10 md:pl-0 md:pt-11" style={delay(0.2 + index * 0.45)}>
                  <span aria-hidden className="motion-node absolute left-0 top-1 size-5 rotate-45 border-4 border-gold bg-brand transition-[rotate,background-color] duration-500 group-hover:rotate-[225deg] group-hover:bg-gold md:top-0" />
                  <h4 className="font-display text-lg font-extrabold text-white">{title}</h4>
                  <p className="mt-1 text-sm leading-6 text-white/80">{detail}</p>
                </li>
              ))}
            </ol>
            </InView>
          </div>
        </div>
      </section>

      {/* Group: a sky full of kites */}
      <section id="group" aria-labelledby="group-heading" className="scroll-mt-20 bg-coral text-brand-dark">
        {/* with nothing to book, the notice sits beside the introduction; dates get the full width */}
        <div className={`container-page grid grid-cols-1 gap-10 py-14 sm:py-20 ${groups.length ? "" : "lg:grid-cols-[1.2fr_1fr] lg:items-center lg:gap-16"}`}>
          <div>
            <InView className="w-fit"><KiteFlock count={5} onCoral /></InView>
            <h2 id="group-heading" className="mt-5 text-4xl font-extrabold leading-tight text-brand-dark sm:text-5xl">
              Group Counselling
            </h2>
            <p className="mt-5 max-w-xl text-lg leading-8">
              Scheduled sessions for students after Class 10. Each date has a limited number of seats.
            </p>
          </div>
          {groups.length ? (
            <Bookings {...shared} services={groups} enquiryLabel="Ask about group sessions" />
          ) : (
            <div className="rounded-md bg-surface p-6 text-ink sm:p-8">
              <h3 className="text-xl font-extrabold">No Group Dates Yet</h3>
              <p className="mt-2 leading-7 text-muted">When a session is scheduled, you’ll see its date, fee and free seats here.</p>
              <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
                <Link href="/contact#enquiry" className="btn btn-primary">Ask about group sessions</Link>
                <a href="#individual" className="text-link py-2 text-sm">See one-to-one times</a>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Assessment: a measuring sheet */}
      <section
        id="assessment" aria-labelledby="assessment-heading"
        className="scroll-mt-20 bg-paper [background-image:linear-gradient(#0e4a4d14_1px,transparent_1px),linear-gradient(90deg,#0e4a4d14_1px,transparent_1px)] [background-size:28px_28px]"
      >
        <div className="container-page grid gap-12 py-16 sm:py-24 lg:grid-cols-[1.2fr_1fr] lg:gap-16">
          <div>
            <InView className="w-fit"><InteractiveScale /></InView>
            <h2 id="assessment-heading" className="mt-6 text-4xl font-extrabold leading-tight sm:text-5xl">Aptitude Assessment</h2>
            <p className="mt-5 max-w-xl text-lg leading-8">
              Career aptitude and psychometric assessment is a separate service from counselling, with its own fee.
            </p>
            <InView className="mt-8 grid border-2 border-brand bg-surface sm:grid-cols-2">
              <div className="border-b-2 border-brand p-5 sm:border-b-0 sm:border-r-2">
                <h3 className="text-lg font-extrabold">It Helps You</h3>
                <ul className="mt-3 space-y-2 text-sm leading-6">
                  {["Describe your aptitudes", "Notice patterns in your interests", "Start a better-informed conversation"].map((t, i) => (
                    <li key={t} className="motion-step flex gap-2" style={delay(i * 0.3)}><Check aria-hidden size={18} className="mt-0.5 shrink-0 text-lagoon" />{t}</li>
                  ))}
                </ul>
              </div>
              <div className="p-5">
                <h3 className="text-lg font-extrabold">It Does Not</h3>
                <ul className="mt-3 space-y-2 text-sm leading-6">
                  {["Decide a career for you", "Predict marks or guarantee admission", "Measure what you are worth"].map((t, i) => (
                    <li key={t} className="motion-step flex gap-2" style={delay(0.9 + i * 0.3)}><X aria-hidden size={18} className="mt-0.5 shrink-0 text-danger" />{t}</li>
                  ))}
                </ul>
              </div>
            </InView>
          </div>
          <div className="self-center border-2 border-brand bg-surface">
            <Bookings {...shared} services={catalogue.services.filter((s) => s.category === "assessment")} enquiryLabel="Ask about assessment" />
          </div>
        </div>
      </section>

      <p className="container-page py-8 text-sm leading-7 text-muted">
        Joining or venue details appear in your dashboard once KITES adds them. For cancellations and rescheduling, see the{" "}
        <Link href="/refund-policy" className="text-link">refunds and cancellations policy</Link>.
      </p>
    </div>
  );
}
