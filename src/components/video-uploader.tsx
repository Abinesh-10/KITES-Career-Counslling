"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import * as tus from "tus-js-client";
import { beginUpload, finishUpload, refreshUploadStatus } from "@/app/actions/admin-videos";

/** Uploads straight from the admin's browser to Bunny Stream (resumable TUS). */
export function VideoUploader({ videoId, kind, label, confirm }: { videoId: string; kind: "main" | "preview"; label: string; confirm?: string }) {
  const router = useRouter();
  const inputId = useId();
  const upload = useRef<tus.Upload | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const busy = percent !== null;

  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  useEffect(() => () => void upload.current?.abort(), []);

  const fail = async (text: string) => {
    setPercent(null);
    setMessage({ ok: false, text });
    if (kind === "main") await finishUpload(videoId, false).catch(() => {});
    router.refresh();
  };

  async function start() {
    if (!file || (confirm && !window.confirm(confirm))) return;
    setMessage(null);
    setPercent(0);
    const result = await beginUpload(videoId, kind).catch(() => ({ error: "The server couldn’t be reached.", ticket: undefined }));
    if (!result.ticket) {
      setPercent(null);
      setMessage({ ok: false, text: result.error ?? "The upload couldn’t start." });
      return;
    }
    upload.current = new tus.Upload(file, {
      endpoint: result.ticket.endpoint,
      headers: result.ticket.headers,
      metadata: { filetype: file.type, title: file.name },
      retryDelays: [0, 3000, 5000, 10000, 20000, 60000],
      storeFingerprintForResuming: false,
      onProgress: (sent, total) => setPercent(Math.floor((sent / total) * 100)),
      onError: () => void fail("The upload failed. Check your connection and try again."),
      onSuccess: async () => {
        if (kind === "main") await finishUpload(videoId, true);
        setPercent(null);
        setFile(null);
        setMessage({
          ok: true,
          text: kind === "main" ? "Upload complete. Bunny is now processing the video." : "Preview uploaded. It will play once Bunny finishes processing it.",
        });
        router.refresh();
      },
    });
    upload.current.start();
  }

  return (
    <div className="space-y-3">
      <div className="field">
        <label htmlFor={inputId} className="label">{label}</label>
        <input id={inputId} type="file" accept="video/*" disabled={busy} className="input" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </div>
      {busy ? (
        <div>
          <div role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-2 bg-line">
            <div className="h-full bg-lagoon" style={{ width: `${percent}%` }} />
          </div>
          <div className="mt-2 flex items-center justify-between gap-3 text-sm">
            <span>{percent}% uploaded. Keep this page open.</span>
            <button type="button" className="btn btn-danger btn-sm" onClick={async () => { await upload.current?.abort(); await fail("Upload cancelled."); }}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn btn-outline btn-sm" disabled={!file} onClick={start}>Upload</button>
      )}
      {message && (
        <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-sm font-medium text-lagoon" : "field-error"}>{message.text}</p>
      )}
    </div>
  );
}

export function ProcessingStatus({ videoId }: { videoId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const check = () => startTransition(async () => { await refreshUploadStatus(videoId); router.refresh(); });

  useEffect(() => {
    const timer = window.setInterval(() => void refreshUploadStatus(videoId).then(() => router.refresh()), 15_000);
    return () => window.clearInterval(timer);
  }, [videoId, router]);

  return (
    <button type="button" className="btn btn-outline btn-sm" disabled={pending} onClick={check}>
      {pending ? "Checking…" : "Check processing status"}
    </button>
  );
}
