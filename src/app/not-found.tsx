import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";
import { Patang } from "@/components/patang";
import { getViewer } from "@/lib/auth";
import { isBuildingMode } from "@/lib/dev-login";

export default async function NotFound() {
  // admin pages answer "not found" to students, which is confusing while building
  const testStudent = (await isBuildingMode()) && (await getViewer())?.role === "student";
  return (
    <main id="main" className="container-page relative overflow-hidden py-16">
      <BrandMark />
      {/* a kite that has slipped its string drifts slowly across an empty sky */}
      <div aria-hidden className="lost-kite pointer-events-none absolute left-0 top-28 h-16 w-36 motion-reduce:left-1/2">
        <svg viewBox="0 0 70 40" className="absolute left-0 top-7 h-9 w-[4.5rem] overflow-visible" fill="none">
          <path d="M0 24C12 14 18 32 32 24S54 14 70 18" stroke="currentColor" strokeWidth="1.5" strokeDasharray="5 4" className="text-brand/40" />
        </svg>
        <Patang className="loader-kite absolute right-6 top-0 h-14 w-12" />
      </div>
      <p className="eyebrow mt-16">Error 404</p>
      <h1 className="mt-3 text-3xl font-extrabold">That page isn’t here</h1>
      <p className="mt-4 max-w-md leading-7 text-muted">The link may be old, or the programme may no longer be listed.</p>
      {testStudent && (
        <p className="mt-4 max-w-md border-l-4 border-gold pl-3 font-bold leading-7">
          Building mode: you are signed in as the test student, in every tab. For an admin page, open Building mode and choose Enter as admin.
        </p>
      )}
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/programmes" className="btn btn-primary">Browse programmes</Link>
        <Link href="/" className="btn btn-outline">Home page</Link>
      </div>
    </main>
  );
}
