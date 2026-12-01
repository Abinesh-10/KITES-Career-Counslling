import Link from "next/link";
import { Patang } from "@/components/patang";
import { brand } from "@/lib/brand";

/** KITES drawn as paths, so the wordmark never depends on a loaded font. */
function Wordmark({ className }: { className: string }) {
  return (
    <svg aria-hidden viewBox="0 0 94 20" className={className} fill="none" stroke="currentColor" strokeWidth="4.6" strokeLinejoin="miter">
      {/* K is a solid shape so its joint stays crisp; then I, T, E, S */}
      <path d="M0 0H4.6V8.3L12.4 0H18.4L9.8 9 19 20H13L6.6 12.2 4.6 14.3V20H0Z" fill="currentColor" stroke="none" />
      <path d="M26.3 0V20" />
      <path d="M33.5 2.3H51M42.2 2.3V20" />
      <path d="M70 2.3H58.3V17.7H70M58.3 10H68" />
      <path d="M89.5 4.6C87.8 2.8 85.8 2.3 83.3 2.3c-3.2 0-5.4 1.5-5.4 3.9 0 5.3 11.8 2.6 11.8 7.7 0 2.4-2.4 3.8-5.6 3.8-2.8 0-5.1-.9-6.7-2.6" />
    </svg>
  );
}

/**
 * TEMPORARY identity until the client supplies official artwork: a patang beside
 * custom lettering.
 */
export function BrandMark({ inverted = false, href = "/" }: { inverted?: boolean; href?: string }) {
  return (
    <Link href={href} aria-label={`${brand.fullName}, home`} className="inline-flex items-center gap-3">
      <Patang onDark={inverted} className="h-12 w-10 shrink-0 -rotate-6" />
      <span className={`flex flex-col ${inverted ? "text-white" : "text-brand"}`}>
        <Wordmark className="h-[1.2rem] w-[5.65rem]" />
        <span className="mt-1.5 font-display text-[0.625rem] font-bold leading-none tracking-[0.005em]">
          {brand.descriptor}
        </span>
      </span>
    </Link>
  );
}
