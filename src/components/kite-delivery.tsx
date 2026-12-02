"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useFormResult } from "@/components/form";
import { Patang } from "@/components/patang";
import { counsellor } from "@/content/site";

type Point = { x: number; y: number };
const FLIGHT_MS = 2400;
const SHOW_MS = 7000;

const curve = (a: Point, b: Point, c: Point, t: number): Point => ({
  x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * b.x + t * t * c.x,
  y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * b.y + t * t * c.y,
});

/**
 * When an enquiry has really been sent, a kite lifts off the button 
 * and flies to Premalatha. It only plays on success, so it never claims a delivery that failed.
 */
export function KiteDelivery() {
  const result = useFormResult();
  const marker = useRef<HTMLSpanElement>(null);
  const [flight, setFlight] = useState<{ id: number; from: Point } | null>(null);

  useEffect(() => {
    if (!result.ok) return;
    const button = marker.current?.previousElementSibling ?? marker.current;
    const box = (button?.querySelector("[data-kite-icon]") ?? button)?.getBoundingClientRect();
    setFlight({ id: Date.now(), from: box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: innerWidth / 2, y: innerHeight / 2 } });
  }, [result]);

  return (
    <>
      <span ref={marker} aria-hidden className="hidden" />
      {flight && typeof document !== "undefined" && createPortal(<Flight key={flight.id} from={flight.from} onDone={() => setFlight(null)} />, document.body)}
    </>
  );
}

function Flight({ from, onDone }: { from: Point; onDone: () => void }) {
  const card = useRef<HTMLDivElement>(null);
  const kite = useRef<HTMLDivElement>(null);
  const [landed, setLanded] = useState(false);

  useEffect(() => {
    // the kite that sits in the button is the one that flies, so it is gone from the button until it has landed
    const icons = [...document.querySelectorAll<HTMLElement>("[data-kite-icon]")];
    const hideIcons = (hidden: boolean) => icons.forEach((icon) => { icon.style.visibility = hidden ? "hidden" : ""; });
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const hide = window.setTimeout(onDone, SHOW_MS);
    const target = card.current?.getBoundingClientRect();
    if (calm || !target || !kite.current) {
      setLanded(true);
      return () => window.clearTimeout(hide);
    }
    hideIcons(true);
    const end = { x: target.left + 34, y: target.top + target.height / 2 };
    // the kite rises in a wide arc above the page before it drops onto her
    const lift = { x: (from.x + end.x) / 2 - 80, y: Math.min(from.y, end.y) - Math.max(160, innerHeight * 0.3) };
    const steps = 48;
    const points = Array.from({ length: steps + 1 }, (_, i) => curve(from, lift, end, i / steps));
    const frames = points.map((p, i) => {
      const next = points[Math.min(i + 1, steps)];
      const prev = points[Math.max(i - 1, 0)];
      // a steady lean into the wind, a little sway, and a small nudge from sideways speed; never a spin
      const push = Math.max(-8, Math.min(8, (next.x - prev.x) * 0.2));
      const lean = Math.max(-10, Math.min(28, 14 + Math.sin(i / 3.2) * 6 + push));
      const t = i / steps;
      return { transform: `translate(${p.x - 22}px, ${p.y - 26}px) rotate(${lean}deg) scale(${1.1 - t * 0.55})`, opacity: t > 0.97 ? 0 : 1, offset: t };
    });
    const flyer = kite.current.animate(frames, { duration: FLIGHT_MS, easing: "cubic-bezier(0.45, 0.05, 0.35, 1)", fill: "forwards" });
    flyer.finished.then(() => { setLanded(true); hideIcons(false); }).catch(() => {});
    return () => { window.clearTimeout(hide); flyer.cancel(); hideIcons(false); };
  }, [from, onDone]);

  return (
    <div aria-hidden={false} className="pointer-events-none fixed inset-0 z-[70]">
      <div ref={kite} className="absolute left-0 top-0 h-[52px] w-11 drop-shadow-md" style={{ opacity: landed ? 0 : 1 }}>
        <Patang className="h-full w-full" />
      </div>

      <div ref={card} role="status" className="absolute right-4 top-24 flex w-[min(21rem,calc(100vw-2rem))] items-center gap-4 rounded-md border-t-4 border-gold bg-brand-dark p-4 text-white shadow-xl sm:right-8">
        <div className="relative size-[68px] shrink-0">
          <div className="relative size-full overflow-hidden rounded-full border-2 border-white/70">
            <Image src={counsellor.photo} alt="" fill sizes="68px" className="object-cover" />
          </div>
          {landed && <span aria-hidden className="pulse-once absolute inset-0 rounded-full border-2 border-gold" />}
        </div>
        <div className="min-w-0">
          <p className="font-display text-lg font-extrabold leading-tight">{landed ? "Sent to Premalatha Ma’am" : "On its way to Premalatha Ma’am…"}</p>
          <p className="mt-1 text-sm leading-5 text-white/80">{landed ? "Your enquiry is now in her inbox. She will get back to you the way you chose." : "Your enquiry is flying over now."}</p>
        </div>
      </div>
    </div>
  );
}
