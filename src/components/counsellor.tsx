import Image from "next/image";
import Link from "next/link";
import { Patang } from "@/components/patang";
import { counsellor } from "@/content/site";

/** Her photograph, with a patang caught on one corner. */
export function CounsellorPhoto({ priority = false, onDark = false }: { priority?: boolean; onDark?: boolean }) {
  return (
    <figure className="relative mx-auto w-full max-w-[27rem]">
      <Patang onDark={onDark} className="absolute -left-4 -top-12 z-10 h-28 w-24 -rotate-[18deg] drop-shadow-md sm:-left-12" />
      <div className="relative aspect-square overflow-hidden rounded-[3px] bg-brand-dark">
        <Image
          src={counsellor.photo} alt={`${counsellor.name}, founder of KITES`} fill priority={priority}
          sizes="(min-width: 640px) 27rem, 90vw" className="object-cover"
        />
      </div>
      <figcaption className={`flex flex-wrap items-baseline justify-between gap-x-4 border-b-2 py-3 ${onDark ? "border-gold text-white" : "border-brand text-ink"}`}>
        <span className="font-display text-xl font-extrabold">{counsellor.name}</span>
        <span className="text-sm">{counsellor.qualifications.join(", ")}</span>
      </figcaption>
    </figure>
  );
}

/** Profile and quote. Set showPhoto={false} where the photo already appears above. */
export function CounsellorSection({
  enquiryHref = "#enquiry", showPhoto = true,
}: { enquiryHref?: string; showPhoto?: boolean }) {
  return (
    <section aria-labelledby="counsellor-heading" className="bg-brand text-white">
      <div className="container-page grid items-center gap-14 py-16 sm:py-24 lg:grid-cols-2 lg:gap-20">
        {showPhoto ? <CounsellorPhoto onDark /> : (
          <blockquote className="font-display text-3xl font-extrabold leading-[1.3] sm:text-4xl">
            <span aria-hidden className="mb-1 block text-7xl leading-[0.6] text-gold">“</span>
            {counsellor.philosophy}
          </blockquote>
        )}
        <div>
          <h2 id="counsellor-heading" className="text-3xl font-extrabold text-white sm:text-4xl">
            {showPhoto ? "Meet Your Counsellor" : `Meet ${counsellor.name}`}
          </h2>
          <p className="mt-3 font-semibold text-turquoise">{counsellor.role} of KITES</p>
          <p className="mt-6 max-w-xl text-lg leading-8 text-white/85">{counsellor.introduction}</p>
          {showPhoto && (
            <blockquote className="mt-6 max-w-xl font-display text-xl font-bold leading-8 text-gold">“{counsellor.philosophy}”</blockquote>
          )}
          <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Link href="/counselling" className="btn btn-accent">Book a session with {counsellor.name}</Link>
            <Link href={enquiryHref} className="py-2 text-sm font-semibold underline underline-offset-4">Ask a question first</Link>
            <a href={counsellor.linkedinUrl} className="py-2 text-sm font-semibold underline underline-offset-4" target="_blank" rel="noopener noreferrer">LinkedIn</a>
          </div>
        </div>
      </div>
    </section>
  );
}
