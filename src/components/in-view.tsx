"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Starts the "motion-*" animations inside it (see globals.css) when it scrolls
 * into view, and rearms them once it has left the screen. Without JavaScript, or
 * with reduced motion, no state is set and everything simply shows.
 */
export function InView({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [motion, setMotion] = useState<"waiting" | "play">();

  useEffect(() => {
    const element = ref.current;
    if (!element || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio >= 0.35) setMotion("play");
      else if (!entry.isIntersecting) setMotion("waiting");
    }, { threshold: [0, 0.35] });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return <div ref={ref} data-motion={motion} className={className}>{children}</div>;
}
