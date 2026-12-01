"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-reads server data a limited number of times while something is pending. */
export function AutoRefresh({ everyMs = 4000, times = 10 }: { everyMs?: number; times?: number }) {
  const router = useRouter();
  useEffect(() => {
    let count = 0;
    const timer = window.setInterval(() => {
      count += 1;
      if (count >= times) window.clearInterval(timer);
      router.refresh();
    }, everyMs);
    return () => window.clearInterval(timer);
  }, [router, everyMs, times]);
  return null;
}
