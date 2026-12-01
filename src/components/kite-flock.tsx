"use client";

import { useEffect, useRef, useState } from "react";
import { Patang } from "@/components/patang";
import { flightPath } from "@/lib/kite-flight";

const TILT = ["-rotate-12", "rotate-6", "rotate-[18deg]", "-rotate-3", "rotate-12", "-rotate-[16deg]", "rotate-3"];
const SIZE = { solo: "h-16 w-14", large: "h-10 w-9", small: "h-8 w-7" };
const AWAY_MS = 2600;
const HOME_MS = 2400;
/** a moment of empty sky before they come back */
const PAUSE_MS = 500;
const STAGGER_MS = 150;

type Props = {
  count: number; size?: keyof typeof SIZE; className?: string; onDark?: boolean; onCoral?: boolean;
};

/**
 * Kites you can press. Each one rides the wind away and stays there; once the
 * whole flock has gone, they glide back along the way they went.
 */
export function KiteFlock({ count, size = count === 1 ? "solo" : "large", className = "", onDark, onCoral }: Props) {
  // one entry per kite that is currently in the air or gone
  const [gone, setGone] = useState<number[]>([]);
  const [returning, setReturning] = useState(false);
  const bodies = useRef<(HTMLSpanElement | null)[]>([]);
  const flights = useRef<Animation[]>([]);
  const away = useRef(new Set<number>());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /** the same sky for leaving and returning, each kite a little differently */
  const route = (index: number) => flightPath({
    reach: Math.min(520, window.innerWidth * 0.42), climb: window.innerHeight * 0.72, variation: index,
  });

  async function comeHome() {
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    if (!mounted.current) return;
    setReturning(true);
    const still = calm();
    const back = bodies.current.slice(0, count).map((body, index) => body?.animate(
      still ? [{ opacity: 0 }, { opacity: 1 }] : route(index).reverse().map((frame, i, all) => ({ ...frame, offset: i / (all.length - 1) })),
      // slowing as it arrives, like a kite being reeled in
      { duration: still ? 300 : HOME_MS, delay: index * STAGGER_MS, easing: "cubic-bezier(0.22, 0.7, 0.3, 1)", fill: "both" },
    ));
    // the return has taken over, so the "stayed away" poses can be dropped
    flights.current.forEach((flight) => flight.cancel());
    flights.current = [];
    await Promise.all(back.map((a) => a?.finished.catch(() => undefined)));
    back.forEach((a) => a?.cancel());
    if (!mounted.current) return;
    away.current.clear();
    setGone([]);
    setReturning(false);
  }

  async function fly(index: number) {
    const body = bodies.current[index];
    if (!body || returning || gone.includes(index)) return;
    setGone((list) => [...list, index]);
    const still = calm();
    const flight = body.animate(
      still ? [{ opacity: 1 }, { opacity: 0 }] : route(index),
      // a gentle start while the wind takes hold, then away
      { duration: still ? 300 : AWAY_MS, easing: "cubic-bezier(0.45, 0.05, 0.7, 0.75)", fill: "forwards" },
    );
    flights.current.push(flight);
    await flight.finished.catch(() => undefined);
    away.current.add(index);
    if (mounted.current && away.current.size === count) comeHome();
  }

  const string = onDark ? "text-white/80" : onCoral ? "text-brand-dark/70" : "text-brand/60";

  return (
    <div className={className}>
      {/* the flock's own animations (globals.css) move the buttons; flights move the span inside */}
      <span className="motion-flock flex items-end gap-1 [.justify-center_&]:justify-center">
        {Array.from({ length: count }, (_, i) => {
          const airborne = returning || gone.includes(i);
          return (
            <button
              key={i} type="button" onClick={() => fly(i)} aria-disabled={airborne}
              aria-label={count === 1 ? "Let the kite fly" : `Let kite ${i + 1} of ${count} fly`}
              className={`relative block rounded-sm ${airborne ? "z-40 cursor-default" : "kite-idle z-10"} ${i % 2 ? "mb-3" : ""}`}
            >
              <span ref={(element) => { bodies.current[i] = element; }} className="relative block">
                {/* the string only shows once the kite is in the air */}
                <svg
                  aria-hidden viewBox="0 0 20 60" fill="none"
                  className={`pointer-events-none absolute left-1/2 top-[88%] h-[130%] w-[45%] -translate-x-1/2 transition-opacity duration-500 motion-reduce:hidden ${string} ${airborne ? "opacity-100" : "opacity-0"}`}
                >
                  <g className={airborne ? "kite-string" : undefined}>
                    <path d="M10 0C18 12 2 22 10 34S6 50 3 60" stroke="currentColor" strokeWidth="1.4" />
                    <path d="M8 18l8 5v-5l-8 5zM3 40l8 5v-5l-8 5z" className="fill-gold" />
                  </g>
                </svg>
                <Patang onDark={onDark} onCoral={onCoral} className={`kite-shape relative ${SIZE[size]} ${TILT[i % TILT.length]} ${airborne ? "[filter:drop-shadow(0_0_1px_#fbf8ef)_drop-shadow(0_0_1px_#fbf8ef)]" : ""}`} />
              </span>
            </button>
          );
        })}
      </span>
    </div>
  );
}
