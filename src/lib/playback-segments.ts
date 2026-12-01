/**
 * Turns the player's time updates into continuously played segments. A jump
 * (seek) closes the current segment, so skipped parts are never reported.
 */
export type Segment = { from: number; to: number };

/** Largest gap between two updates that still counts as normal playback. */
const MAX_STEP = 4;

export function createSegmentTracker() {
  let from: number | null = null;
  let last = 0;
  const closed: Segment[] = [];

  const close = () => {
    if (from !== null && last > from) closed.push({ from, to: last });
    from = null;
  };

  return {
    update(seconds: number) {
      if (from !== null && (seconds < last || seconds - last > MAX_STEP)) close();
      from ??= seconds;
      last = seconds;
    },
    /** Returns everything played since the previous call and keeps tracking. */
    take(): Segment[] {
      const current = from;
      close();
      if (current !== null) from = last;
      return closed.splice(0);
    },
    /** Forget the current position, e.g. after a pause. */
    reset() {
      from = null;
    },
    position: () => last,
  };
}
