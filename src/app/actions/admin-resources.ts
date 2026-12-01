"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { intField } from "@/lib/admin-input";
import { requireAdmin } from "@/lib/auth";
import { parseForm, uuidField, type ActionState } from "@/lib/forms";
import { isPdf, MAX_PDF_BYTES } from "@/lib/resources";
import { createAdminClient } from "@/lib/supabase/admin";

// Server Actions are public HTTP endpoints: every export starts with requireAdmin().

const details = z.object({
  title: z.string().trim().min(3, "Use at least 3 characters.").max(160),
  detail: z.string().trim().max(300, "Keep the description under 300 characters."),
});
const uploadedPath = z.string().regex(/^[0-9a-f-]{36}\.pdf$/);

/** Step 1: a one-time link so the browser can send the file straight to storage. */
export async function beginResourceUpload(size: number) {
  await requireAdmin();
  if (!Number.isInteger(size) || size < 1 || size > MAX_PDF_BYTES) return { error: "The PDF must be 15 MB or smaller." };
  const path = `${randomUUID()}.pdf`;
  const { data, error } = await createAdminClient().storage.from("resources").createSignedUploadUrl(path);
  if (error) return { error: "Storage didn’t accept the request. Check that the database setup is complete." };
  return { path, token: data.token };
}

/** Step 2: check what actually arrived before listing it. */
export async function finishResourceUpload(path: string, input: { title: string; detail: string; publish: boolean }) {
  await requireAdmin();
  const parsed = details.safeParse(input);
  if (!uploadedPath.safeParse(path).success || !parsed.success) {
    return { error: parsed.error?.issues[0]?.message ?? "Invalid upload." };
  }
  const db = createAdminClient();
  const file = await db.storage.from("resources").download(path);
  if (file.error) return { error: "The upload didn’t arrive. Please try again." };
  const bytes = new Uint8Array(await file.data.arrayBuffer());
  if (!isPdf(bytes) || bytes.length > MAX_PDF_BYTES) {
    await db.storage.from("resources").remove([path]);
    return { error: "That file isn’t a PDF of 15 MB or less." };
  }

  const last = await db.from("resources").select("sort_order").order("sort_order", { ascending: false }).limit(1).maybeSingle();
  const { error } = await db.from("resources").insert({
    ...parsed.data, file_path: path, file_size: bytes.length,
    is_published: input.publish === true, sort_order: (last.data?.sort_order ?? 0) + 1,
  });
  if (error) {
    await db.storage.from("resources").remove([path]);
    return { error: "The resource couldn’t be saved." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function updateResource(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { data, values, failure } = parseForm(details.extend({ id: uuidField, sortOrder: intField(0, 999) }), form);
  if (failure) return failure;
  const { error } = await createAdminClient().from("resources")
    .update({ title: data.title, detail: data.detail, sort_order: data.sortOrder }).eq("id", data.id);
  if (error) return { ok: false, message: "The changes couldn’t be saved.", values };
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved.", values };
}

export async function setResourcePublished(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = z.object({ id: uuidField, publish: z.enum(["true", "false"]) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "Invalid request." };
  const publish = parsed.data.publish === "true";
  const { error } = await createAdminClient().from("resources").update({ is_published: publish }).eq("id", parsed.data.id);
  if (error) return { ok: false, message: "Nothing was changed. Please try again." };
  revalidatePath("/", "layout");
  return { ok: true, message: publish ? "Now listed on the Workbooks page." : "Removed from the Workbooks page." };
}

export async function deleteResource(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = uuidField.safeParse(form.get("id"));
  if (!id.success) return { ok: false, message: "Invalid request." };
  const db = createAdminClient();
  const { data, error } = await db.from("resources").delete().eq("id", id.data).select("file_path");
  if (error || !data.length) return { ok: false, message: "The resource couldn’t be deleted." };
  // files shipped with the site stay in the project; uploaded ones are removed
  const path = data[0].file_path as string;
  if (!path.startsWith("/")) {
    const removed = await db.storage.from("resources").remove([path]);
    if (removed.error) console.error("Resource file not removed", path, removed.error.message);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Deleted." };
}
