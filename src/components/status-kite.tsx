import { Patang } from "@/components/patang";

/**
 * Payment result: after a confirmed payment a kite drifts down and settles with its string gone slack;
 * while the bank is still confirming, it holds steady in the breeze. Plain decoration, so it says nothing aloud.
 * With reduced motion the kite simply sits at rest.
 */
export function StatusKite({ mode }: { mode: "landed" | "waiting" }) {
  const landed = mode === "landed";
  return (
    <div aria-hidden className="relative mb-3 h-28 w-28">
      <svg viewBox="-20 0 40 120" className="absolute left-1/2 top-12 h-[4.5rem] w-7 -translate-x-1/2 overflow-visible" fill="none">
        <path
          className={landed ? "success-string" : ""}
          d={landed ? "M0 0 C 26 40 -22 84 0 120" : "M0 0 C 4 40 -4 80 0 120"}
          stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
          style={{ color: "color-mix(in srgb, var(--color-brand) 55%, transparent)" }}
        />
      </svg>
      <Patang className={`absolute left-1/2 top-0 h-[3.25rem] w-11 -translate-x-1/2 ${landed ? "success-kite" : "waiting-kite"}`} />
    </div>
  );
}
