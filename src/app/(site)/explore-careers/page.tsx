import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ProgrammesTabs } from "@/components/programmes-tabs";
import { PageHeader } from "@/components/ui";
import { getViewer } from "@/lib/auth";
import { listCategories } from "@/lib/data/categories";

export const metadata: Metadata = {
  title: "Explore careers: PCM, PCB and Designing",
  description: "Career exploration for PCM (Physics, Chemistry, Mathematics), PCB (Physics, Chemistry, Biology) and design students.",
  alternates: { canonical: "/explore-careers" },
};

const STREAMS = [
  {
    code: "PCM", id: "pcm", listLabel: "PCM stands for", lettered: true, href: "/programmes/pcm", subjects: ["Physics", "Chemistry", "Mathematics"],
    line: "Beyond engineering", areas: ["Sciences", "Mathematics", "Technology", "Interdisciplinary careers"],
    field: "bg-brand text-white", heading: "text-white", button: "btn-light",
  },
  {
    code: "PCB", id: "pcb", listLabel: "PCB stands for", lettered: true, href: "/programmes/pcb", subjects: ["Physics", "Chemistry", "Biology"],
    line: "Beyond MBBS", areas: ["Healthcare", "Life sciences", "Biotechnology", "Research"],
    field: "bg-coral text-brand-dark", heading: "text-brand-dark", button: "btn-primary",
  },
  {
    code: "Designing", id: "designing", listLabel: "Design disciplines", lettered: false, href: "/programmes/designing",
    subjects: ["Product design", "Communication design", "Fashion design", "Interior design", "Animation"],
    line: "Beyond drawing", areas: ["Choosing a field", "Portfolio", "Entrance tests", "College research"],
    field: "bg-gold text-brand-dark", heading: "text-brand-dark", button: "btn-primary",
  },
];

export default async function ExploreCareersPage() {
  // the videos are for signed-in students, so only they see the tab bar that leads to them
  const viewer = await getViewer();
  const categories = viewer ? await listCategories() : [];
  return (
    <>
      <PageHeader title="Explore careers: PCM, PCB and Designing" intro="Each path opens more routes than the ones everyone talks about." />
      {viewer && <ProgrammesTabs categories={categories} current="explore" />}
      {STREAMS.map((stream) => (
        <section key={stream.code} id={stream.id} aria-labelledby={`${stream.code}-heading`} className={stream.field}>
          <div className="container-page grid gap-10 py-14 sm:py-20 lg:grid-cols-[1fr_1.15fr] lg:gap-20">
            <div>
              <h2 id={`${stream.code}-heading`} className={`text-7xl font-extrabold leading-none tracking-tight sm:text-8xl ${stream.heading}`}>
                {stream.code}
              </h2>
              {/* an abbreviation spelt out one letter per line, or the fields within design */}
              <ul aria-label={stream.listLabel} className="mt-8">
                {stream.subjects.map((subject) => (
                  <li key={subject} className="flex items-baseline border-t border-current/30 py-3 font-display text-2xl font-extrabold sm:text-3xl">
                    {stream.lettered
                      ? <span className="w-12 shrink-0">{subject.charAt(0)}</span>
                      : <span aria-hidden className="mr-7 size-4 shrink-0 rotate-45 self-center border-[3px] border-current" />}
                    <span>{subject}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="self-center">
              <p className="font-display text-3xl font-extrabold sm:text-4xl">{stream.line}</p>
              <ul className="mt-6 flex flex-wrap gap-3">
                {stream.areas.map((area) => (
                  <li key={area} className="border-2 border-current px-4 py-2 font-bold">{area}</li>
                ))}
              </ul>
              <div className="mt-9 flex flex-wrap gap-3">
                {/* the videos need an account, so a visitor who isn't signed in is asked to sign in first */}
                <Link href={viewer ? stream.href : `/login?next=${encodeURIComponent(stream.href)}`} className={`btn ${stream.button}`}>
                  {stream.code} videos <ArrowRight aria-hidden size={16} />
                </Link>
                <Link href="/counselling" className="btn border-2 border-current">Talk to a counsellor</Link>
              </div>
            </div>
          </div>
        </section>
      ))}
    </>
  );
}
