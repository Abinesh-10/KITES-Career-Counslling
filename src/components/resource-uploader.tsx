"use client";

import { createClient } from "@supabase/supabase-js";
import { LoaderCircle, Upload } from "lucide-react";
import { useState } from "react";
import { beginResourceUpload, finishResourceUpload } from "@/app/actions/admin-resources";
import { publicEnv } from "@/lib/env";
import { MAX_PDF_BYTES, tooLarge } from "@/lib/resources";

export function ResourceUploader() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [sizeError, setSizeError] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const file = fields.get("file");
    const title = String(fields.get("title") ?? "").trim();
    const fail = (message: string) => setResult({ ok: false, message });

    // checked before uploading; the server checks again
    if (!(file instanceof File) || !file.size) return fail("Choose a PDF file.");
    // already shown under the file field
    if (tooLarge(file.size, MAX_PDF_BYTES)) return form.querySelector<HTMLInputElement>("#resource-file")?.focus();
    if (title.length < 3) return fail("Give it a title of at least 3 characters.");

    setBusy(true);
    setResult(null);
    try {
      const ticket = await beginResourceUpload(file.size);
      if (!ticket.path || !ticket.token) return fail(ticket.error ?? "The upload couldn’t start.");
      const storage = createClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      }).storage.from("resources");
      const sent = await storage.uploadToSignedUrl(ticket.path, ticket.token, file, { contentType: "application/pdf" });
      if (sent.error) return fail("The upload failed. Check your connection and that the file is a PDF.");
      const saved = await finishResourceUpload(ticket.path, {
        title, detail: String(fields.get("detail") ?? ""),
        publish: fields.get("publish") === "on",
      });
      if (!saved.ok) return fail(saved.error ?? "The resource couldn’t be saved.");
      form.reset();
      setResult({ ok: true, message: "Uploaded." });
    } catch {
      fail("The upload failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {result && (
        <p role={result.ok ? "status" : "alert"} className={`rounded-sm border px-3 py-2.5 text-sm font-medium ${result.ok ? "border-lagoon/40 bg-wash text-brand" : "border-danger/30 bg-danger-wash text-danger"}`}>
          {result.message}
        </p>
      )}
      <div className="field">
        <label htmlFor="resource-file" className="label">PDF file</label>
        <input
          id="resource-file" name="file" type="file" accept="application/pdf,.pdf" className="input"
          aria-invalid={sizeError ? true : undefined} aria-describedby={sizeError ? "resource-file-error" : undefined}
          onChange={(e) => { setResult(null); setSizeError(tooLarge(e.target.files?.[0]?.size ?? 0, MAX_PDF_BYTES, "PDF")); }}
        />
        {sizeError && <p id="resource-file-error" role="alert" className="field-error">{sizeError}</p>}
        <p className="hint">PDF only, up to 15 MB. Anyone can download it, so don’t include student details.</p>
      </div>
      <div className="field">
        <label htmlFor="resource-title" className="label">Title</label>
        <input id="resource-title" name="title" className="input" maxLength={160} />
      </div>
      <div className="field">
        <label htmlFor="resource-detail" className="label">Short description</label>
        <input id="resource-detail" name="detail" className="input" maxLength={300} />
      </div>
      <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
        <input type="checkbox" name="publish" defaultChecked className="size-5 accent-lagoon" />
        Show it on the Workbooks page
      </label>
      <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
        {busy ? <LoaderCircle aria-hidden size={16} className="animate-spin" /> : <Upload aria-hidden size={16} />}
        {busy ? "Uploading…" : "Upload"}
      </button>
    </form>
  );
}
