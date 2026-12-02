import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CounsellorPhoto, CounsellorSection } from "@/components/counsellor";
import { FlightStory } from "@/components/flight-story";
import { brand } from "@/lib/brand";

export const metadata: Metadata = {
  description: "KITES Career Counselling, founded by Premalatha, helps students make informed career choices.",
  alternates: { canonical: "/" },
};

const JOURNEY = [
  { title: "Discover", focus: "Start with the student", detail: "Strengths, interests, and what matters to them and their family." },
  { title: "Explore", focus: "Look past the familiar options", detail: "The courses and careers that could fit, including ones you haven’t heard of." },
  { title: "Choose", focus: "Decide with a clearer picture", detail: "Settle the next step, with a plan for getting there." },
];

const WORK = [
  ["Counselling and Admission Guidance", "Conversations with students and parents about strengths, interests, courses, colleges and how admission works.", "/counselling"],
  ["Career and Education Information", "A growing, plainly written view of the options, including less familiar ones.", "/explore-careers"],
  ["Career-Exploration Videos", "Programmes students can watch at their own pace before deciding what to look into further.", "/explore-careers"],
  ["Student Workbooks", "Free worksheets and checklists to think things through at home.", "/resources"],
];

export default function HomePage() {
  return (
    <>
      <section className="overflow-hidden bg-sand">
        <div className="container-page grid items-center gap-20 py-14 sm:py-20 lg:grid-cols-[1.45fr_1fr]">
          <div>
            <h1 className="rise text-[2.6rem] font-extrabold leading-[1.08] tracking-tight sm:text-6xl">
              Helping Students Make Informed Career Choices
            </h1>
            <p className="rise mt-7 max-w-xl text-xl leading-9 text-ink/85" style={{ "--d": "0.18s" } as React.CSSProperties}>{brand.supportingLine}</p>
            <div className="rise mt-9 flex flex-col gap-3 sm:flex-row" style={{ "--d": "0.34s" } as React.CSSProperties}>
              <Link href="/counselling" className="btn btn-primary px-7">Book counselling</Link>
              <Link href="/contact#enquiry" className="btn border-2 border-brand px-7 text-brand hover:bg-surface">Send an enquiry</Link>
            </div>
          </div>
          <div className="hero-photo"><CounsellorPhoto priority /></div>
        </div>
      </section>

      <section aria-labelledby="journey-heading" className="container-page py-20 sm:py-28">
        <h2 id="journey-heading" className="mb-8 text-4xl font-extrabold">{brand.tagline}</h2>
        <FlightStory stages={JOURNEY} />
      </section>

      <CounsellorSection enquiryHref="/contact#enquiry" showPhoto={false} />

      <section aria-labelledby="work-heading" className="container-page py-16 sm:py-24">
        <h2 id="work-heading" className="text-3xl font-extrabold">What We Do</h2>
        <ul className="mt-10 border-t-2 border-brand">
          {WORK.map(([title, detail, href]) => (
            <li key={title} className="reveal isolate border-b border-brand/20">
              <Link href={href} className="work-row group relative grid gap-2 py-7 md:grid-cols-[1.2fr_1fr_auto] md:items-center md:gap-10">
                <span className="font-display text-xl font-extrabold leading-snug text-brand group-hover:text-lagoon">{title}</span>
                <span className="leading-7 text-muted">{detail}</span>
                <ArrowRight aria-hidden size={24} className="hidden text-brand transition-transform group-hover:translate-x-1.5 md:block" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
