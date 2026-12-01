/**
 * The KITES motif: an Indian paper kite (patang) with its upright spine,
 * bowed cross spar and small triangle tail.
 */
export function Patang({ className = "", onDark = false, onCoral = false }: { className?: string; onDark?: boolean; onCoral?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 40 48" className={className}>
      <path d="M20 1 2 19.5 20 38Z" className={onDark ? "fill-turquoise" : "fill-brand"} />
      {/* a coral half would vanish into a coral background */}
      <path d="M20 1 38 19.5 20 38Z" className={onCoral ? "fill-paper" : "fill-coral"} />
      <path d="M20 36 12.5 47h15Z" className="fill-gold" />
      <path d="M20 1.5V37M5 19C11 9 29 9 35 19" fill="none" strokeWidth="1.5" className={onCoral ? "stroke-coral" : onDark ? "stroke-brand-dark" : "stroke-paper"} />
    </svg>
  );
}

/** A taut, slightly sagging kite string used to divide and connect sections. */
export function KiteString({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 1200 40" preserveAspectRatio="none" className={className}>
      <path d="M0 34C240 40 330 10 560 18S920 40 1200 6" fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
