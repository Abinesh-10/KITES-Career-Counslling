"use client";

import { LoaderCircle, Play } from "lucide-react";
import Link from "next/link";
import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";
import { createSegmentTracker } from "@/lib/playback-segments";
import { formatClock } from "@/lib/format";

type PlayerJs = {
  on: (event: string, handler: (data?: { seconds: number; duration: number }) => void) => void;
  play: () => void;
  pause: () => void;
  setCurrentTime: (seconds: number) => void;
};
declare global {
  interface Window {
    playerjs?: { Player: new (el: HTMLIFrameElement) => PlayerJs };
  }
}

type Lease = {
  sessionId: string; leaseToken: string; embedUrl: string; positionSeconds: number; durationSeconds: number;
  coveredSeconds: number; requiredSeconds: number; viewNumber: number; viewsAllowed: number;
};

type Report = { from: number; to: number; playing: boolean };

type Props = {
  videoId: string;
  title: string;
  hasUnfinishedViewing: boolean;
  nextViewNumber: number;
  viewsAllowed: number;
};

const REPORT_EVERY_MS = 10_000;
/** Pause playback if progress hasn't been saved for this long. */
const OFFLINE_LIMIT_MS = 35_000;

function deviceId() {
  try {
    const existing = localStorage.getItem("playback-device");
    if (existing) return existing;
    const created = crypto.randomUUID();
    localStorage.setItem("playback-device", created);
    return created;
  } catch {
    return crypto.randomUUID();
  }
}

export function Player({ videoId, title, hasUnfinishedViewing, nextViewNumber, viewsAllowed }: Props) {
  const [lease, setLease] = useState<Lease | null>(null);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<{ message: string; code?: string } | null>(null);
  const [scriptReady, setScriptReady] = useState(false);
  const [covered, setCovered] = useState(0);
  const [saveWarning, setSaveWarning] = useState(false);
  const [completed, setCompleted] = useState<number | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const device = useRef("");

  async function start(options: { takeover?: boolean; allowNewView?: boolean } = {}) {
    setStarting(true);
    setProblem(null);
    device.current ||= deviceId();
    try {
      const response = await fetch("/api/playback/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          videoId,
          deviceId: device.current,
          takeover: options.takeover ?? false,
          allowNewView: options.allowNewView ?? !hasUnfinishedViewing,
        }),
      });
      const body = await response.json();
      if (!response.ok) {
        setProblem({ message: body.error ?? "Playback couldn’t start.", code: body.code });
        return;
      }
      setCovered(body.coveredSeconds);
      setCompleted(null);
      setSaveWarning(false);
      setLease(body as Lease);
    } catch {
      setProblem({ message: "We couldn’t reach the server. Check your connection; no viewing was used." });
    } finally {
      setStarting(false);
    }
  }

  const stop = useCallback((message: string, code: string) => {
    setLease(null);
    setProblem({ message, code });
  }, []);

  useEffect(() => {
    if (!lease || !scriptReady || !frame.current || !window.playerjs) return;
    const player = new window.playerjs.Player(frame.current);
    const tracker = createSegmentTracker();
    const queue: Report[] = [];
    let playing = false;
    let sending = false;
    let finished = false;
    let disposed = false;
    let lastSaved = Date.now();
    let current = lease.positionSeconds;

    const payload = (report: Report) =>
      JSON.stringify({ sessionId: lease.sessionId, leaseToken: lease.leaseToken, ...report });

    const send = async () => {
      if (sending || finished || disposed) return;
      sending = true;
      try {
        while (queue.length && !finished && !disposed) {
          const response = await fetch("/api/playback/progress", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: payload(queue[0]),
            signal: AbortSignal.timeout(12_000),
          });
          if (response.status === 401) {
            stop("Your session has ended. Log in again to resume; your place is saved.", "signed_out");
            return;
          }
          if (!response.ok) throw new Error("save failed");
          const body = await response.json();
          queue.shift();
          lastSaved = Date.now();
          setSaveWarning(false);
          if (body.result === "ok") setCovered(body.covered_seconds);
          else if (body.result === "completed") {
            finished = true;
            queue.length = 0;
            setCovered(lease.requiredSeconds);
            setCompleted(body.views_remaining);
          } else if (body.result === "superseded") {
            stop("Playback moved to another device or tab, so it stopped here.", "in_use");
          } else {
            stop("Your access to this video has changed. Return to your dashboard.", "revoked");
          }
        }
      } catch {
        // keep the reports queued and retry; nothing is consumed meanwhile
        if (Date.now() - lastSaved > OFFLINE_LIMIT_MS && playing) player.pause();
        setSaveWarning(true);
      } finally {
        sending = false;
      }
    };

    const flush = (stillPlaying: boolean) => {
      const segments = tracker.take();
      if (!segments.length) segments.push({ from: current, to: current });
      segments.forEach((segment, index) =>
        queue.push({ ...segment, playing: stillPlaying || index < segments.length - 1 }),
      );
      // bound the retry queue during long outages
      if (queue.length > 12) queue.splice(0, queue.length - 12);
      void send();
    };

    player.on("ready", () => {
      const resumeAt = lease.positionSeconds;
      if (resumeAt > 3 && resumeAt < lease.durationSeconds - 5) player.setCurrentTime(resumeAt);
      player.on("timeupdate", (data) => {
        if (!data) return;
        current = data.seconds;
        if (playing) tracker.update(data.seconds);
      });
      player.on("play", () => {
        playing = true;
        lastSaved = Date.now();
        tracker.reset();
        // reclaim the viewing (or learn that it moved elsewhere)
        queue.push({ from: current, to: current, playing: true });
        void send();
      });
      const halt = () => {
        if (!playing) return;
        flush(false);
        playing = false;
        tracker.reset();
      };
      player.on("pause", halt);
      player.on("ended", halt);
    });

    const timer = window.setInterval(() => {
      if (finished) return;
      if (playing) flush(true);
      else if (queue.length) void send();
    }, REPORT_EVERY_MS);

    const onLeave = () => {
      if (finished) return;
      const segment = tracker.take().at(-1) ?? { from: current, to: current };
      void fetch("/api/playback/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload({ ...segment, playing: false }),
        keepalive: true,
      }).catch(() => {});
    };
    window.addEventListener("pagehide", onLeave);

    return () => {
      onLeave();
      disposed = true;
      window.clearInterval(timer);
      window.removeEventListener("pagehide", onLeave);
    };
  }, [lease, scriptReady, stop]);

  const percent = lease ? Math.min(100, Math.round((covered / lease.requiredSeconds) * 100)) : 0;
  const startLabel = hasUnfinishedViewing ? "Resume watching" : `Start viewing ${nextViewNumber} of ${viewsAllowed}`;

  return (
    <div>
      <Script
        src="https://assets.mediadelivery.net/playerjs/playerjs-latest.min.js"
        onReady={() => setScriptReady(true)}
        onError={() => setProblem({ message: "The video player couldn’t load. Check your connection and refresh." })}
      />
      <div className="relative aspect-video w-full overflow-hidden rounded-sm bg-brand-dark">
        {lease && scriptReady ? (
          <iframe
            ref={frame}
            key={lease.leaseToken}
            src={lease.embedUrl}
            title={title}
            className="absolute inset-0 size-full border-0"
            allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-4 p-5 text-center text-white">
            {problem ? (
              <>
                <p role="alert" className="max-w-md text-sm leading-6">{problem.message}</p>
                {problem.code === "in_use" && (
                  <button type="button" className="btn btn-light btn-sm" disabled={starting} onClick={() => start({ takeover: true })}>
                    Watch here instead
                  </button>
                )}
                {problem.code === "confirm_new_view" && (
                  <button type="button" className="btn btn-light btn-sm" disabled={starting} onClick={() => start({ allowNewView: true })}>
                    Begin a new viewing
                  </button>
                )}
                {problem.code === "signed_out" && (
                  <button type="button" className="btn btn-light btn-sm" onClick={() => window.location.reload()}>Log in again</button>
                )}
                {!problem.code && (
                  <button type="button" className="btn btn-light btn-sm" disabled={starting} onClick={() => start()}>Try again</button>
                )}
                <Link href="/dashboard" className="text-sm underline underline-offset-4">Back to my dashboard</Link>
              </>
            ) : (
              <button type="button" className="btn btn-light" disabled={starting} onClick={() => start()}>
                {starting ? <LoaderCircle aria-hidden size={18} className="animate-spin" /> : <Play aria-hidden size={18} />}
                {starting ? "Preparing…" : startLabel}
              </button>
            )}
          </div>
        )}
      </div>

      {lease && (
        <div className="mt-4 space-y-3">
          {completed === null ? (
            <>
              <div className="flex flex-wrap justify-between gap-2 text-sm">
                <span className="font-semibold text-brand">Viewing {lease.viewNumber} of {lease.viewsAllowed}</span>
                <span className="text-muted">
                  {formatClock(covered)} of {formatClock(lease.requiredSeconds)} watched before this viewing counts
                </span>
              </div>
              <div role="progressbar" aria-label="Progress towards completing this viewing" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-1.5 bg-line">
                <div className="h-full bg-lagoon transition-[width]" style={{ width: `${percent}%` }} />
              </div>
              <p className="hint">Play at up to 2× speed. Faster playback and skipped sections aren’t counted as watched.</p>
            </>
          ) : (
            <p role="status" className="rounded-sm border border-lagoon/40 bg-wash px-4 py-3 text-sm text-brand">
              <strong>Viewing {lease.viewNumber} is complete.</strong>{" "}
              {completed > 0
                ? `You have ${completed} ${completed === 1 ? "viewing" : "viewings"} left. You can finish watching this one first.`
                : "That was your last viewing. You can finish watching, but playback closes when you leave this page."}
            </p>
          )}
          {saveWarning && (
            <p role="alert" className="rounded-sm border border-warn/30 bg-warn-wash px-4 py-3 text-sm text-warn">
              Your progress isn’t saving. Check your connection. We’ll keep retrying, and playback pauses if it can’t be saved.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
