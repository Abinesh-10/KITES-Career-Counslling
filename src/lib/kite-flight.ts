/**
 * The path a kite takes when the wind carries it off: one smooth sweep up and
 * to the right, swaying as it goes. It leans into the wind and never flips.
 */
export type FlightFrame = { transform: string; opacity: number; offset: number };

const STEPS = 48;

const bezier = (t: number, a: number, b: number, c: number, d: number) =>
  (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t ** 2 * c + t ** 3 * d;

export function flightPath({ reach, climb, variation = 0 }: {
  /** how far right and how far up it ends, in pixels */
  reach: number; climb: number; variation?: number;
}): FlightFrame[] {
  const spread = 1 + ((variation % 3) - 1) * 0.14;
  const farX = reach * spread;
  const farY = -climb * (2 - spread);

  return Array.from({ length: STEPS + 1 }, (_, step) => {
    const t = step / STEPS;
    // climbs steeply first, then streams away downwind
    const x = bezier(t, 0, farX * 0.02, farX * 0.45, farX);
    const y = bezier(t, 0, farY * 0.48, farY * 0.72, farY);
    // the sway starts and ends at nothing, so there is no jerk at either end
    const sway = Math.sin(t * Math.PI * 4 + variation) * Math.sin(t * Math.PI);
    const lean = 26 * Math.min(1, t * 2.2) + sway * 7;
    const scale = 1 + 0.12 * Math.sin(Math.min(1, t * 2) * Math.PI) - 0.55 * t * t;
    return {
      transform: `translate(${(x + sway * 14).toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(t === 0 ? 0 : lean).toFixed(1)}deg) scale(${scale.toFixed(3)})`,
      opacity: t < 0.74 ? 1 : Number(Math.max(0, 1 - (t - 0.74) / 0.26).toFixed(3)),
      offset: t,
    };
  });
}
