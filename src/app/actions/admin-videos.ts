"use server";

import { randomBytes, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createBunnyVideo, createUploadTicket, deleteBunnyVideo, getBunnyVideo } from "@/lib/bunny";
import { isBunnyConfigured } from "@/lib/env.server";
import { parseForm, uuidField, type ActionState } from "@/lib/forms";
import { imageType, rupeesField, slugify } from "@/lib/admin-input";
import { MAX_THUMBNAIL_BYTES } from "@/lib/resources";
import { createAdminClient } from "@/lib/supabase/admin";

// Server Actions are public HTTP endpoints: every export starts with requireAdmin().

const detailsSchema = z.object({
  title: z.string().trim().min(3, "Use at least 3 characters.").max(160, "Keep the title under 160 characters."),
  description: z.string().trim().max(5000, "Keep the description under 5,000 characters."),
  categoryId: z.uuid("Choose a category."),
  price: rupeesField,
  isFeatured: z.string().optional(),
  previewEnabled: z.string().optional(),
});


async function storeThumbnail(file: FormDataEntryValue | null) {
  if (!(file instanceof File) || file.size === 0) return { path: undefined, error: undefined };
  if (file.size > MAX_THUMBNAIL_BYTES) return { path: undefined, error: "The thumbnail must be 2 MB or smaller." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = imageType(bytes);
  if (!type) return { path: undefined, error: "Use a JPEG, PNG or WebP image." };
  const path = `${randomUUID()}.${type.extension}`;
  const { error } = await createAdminClient().storage.from("thumbnails").upload(path, bytes, { contentType: type.mime });
  if (error) return { path: undefined, error: "The thumbnail couldn’t be uploaded." };
  return { path, error: undefined };
}

export async function saveVideo(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = form.get("id");
  const file = form.get("thumbnail");
  const text = new FormData();
  for (const [key, value] of form.entries()) if (typeof value === "string") text.append(key, value);
  const { data, values, failure } = parseForm(detailsSchema, text);
  if (failure) return failure;

  const thumbnail = await storeThumbnail(file);
  if (thumbnail.error) return { ok: false, message: thumbnail.error, errors: { thumbnail: thumbnail.error }, values };

  const db = createAdminClient();
  const fields = {
    title: data.title,
    description: data.description,
    category_id: data.categoryId,
    price_paise: data.price,
    is_featured: data.isFeatured === "on",
    preview_enabled: data.previewEnabled === "on",
    ...(thumbnail.path ? { thumbnail_path: thumbnail.path } : {}),
  };

  if (typeof id === "string" && id) {
    if (!uuidField.safeParse(id).success) return { ok: false, message: "Invalid video." };
    const previous = await db.from("videos").select("thumbnail_path").eq("id", id).maybeSingle();
    const { error } = await db.from("videos").update(fields).eq("id", id);
    if (error) return { ok: false, message: "The changes couldn’t be saved.", values };
    if (thumbnail.path && previous.data?.thumbnail_path) {
      await db.storage.from("thumbnails").remove([previous.data.thumbnail_path]);
    }
    revalidatePath("/", "layout");
    return { ok: true, message: "Changes saved.", values };
  }

  const slug = `${slugify(data.title)}-${randomBytes(3).toString("hex")}`;
  const { data: created, error } = await db.from("videos").insert({ ...fields, slug }).select("id").single();
  if (error) return { ok: false, message: "The video couldn’t be created.", values };
  redirect(`/admin/videos/${created.id}`);
}

const kindSchema = z.enum(["main", "preview"]);

/** Step 1 of an upload: reserve a Bunny video and sign a direct upload for it. */
export async function beginUpload(videoId: string, kind: "main" | "preview") {
  await requireAdmin();
  if (!uuidField.safeParse(videoId).success || !kindSchema.safeParse(kind).success) return { error: "Invalid request." };
  if (!isBunnyConfigured()) return { error: "Bunny Stream is not configured. Add its settings first." };

  const db = createAdminClient();
  const { data: video } = await db
    .from("videos").select("title, bunny_video_id, preview_bunny_video_id, upload_status, archived_at").eq("id", videoId).maybeSingle();
  if (!video || video.archived_at) return { error: "This video can’t accept uploads." };

  try {
    // retrying an unfinished upload reuses its Bunny entry
    const unfinished = kind === "main" && ["uploading", "failed"].includes(video.upload_status);
    const bunnyId = unfinished && video.bunny_video_id
      ? video.bunny_video_id
      : await createBunnyVideo(kind === "main" ? video.title : `${video.title} (preview)`);

    const update = kind === "main"
      // a replacement file can't be sold until it has finished processing
      ? { bunny_video_id: bunnyId, upload_status: "uploading", duration_seconds: null, is_published: false }
      : { preview_bunny_video_id: bunnyId };
    const { error } = await db.from("videos").update(update).eq("id", videoId);
    if (error) throw new Error(error.message);
    revalidatePath("/admin/videos");
    return { ticket: createUploadTicket(bunnyId) };
  } catch (error) {
    console.error("beginUpload failed", error instanceof Error ? error.message : error);
    return { error: "Bunny Stream didn’t accept the request. Check its settings and try again." };
  }
}

export async function finishUpload(videoId: string, succeeded: boolean) {
  await requireAdmin();
  if (!uuidField.safeParse(videoId).success) return;
  await createAdminClient()
    .from("videos")
    .update({ upload_status: succeeded ? "processing" : "failed" })
    .eq("id", videoId)
    .eq("upload_status", "uploading");
  revalidatePath(`/admin/videos/${videoId}`);
}

/** Asks Bunny for the real processing state and duration. */
export async function refreshUploadStatus(videoId: string) {
  await requireAdmin();
  if (!uuidField.safeParse(videoId).success || !isBunnyConfigured()) return;
  const db = createAdminClient();
  const { data: video } = await db.from("videos").select("bunny_video_id, upload_status").eq("id", videoId).maybeSingle();
  if (!video?.bunny_video_id || video.upload_status === "uploading") return;

  try {
    const remote = await getBunnyVideo(video.bunny_video_id);
    if (remote.state === "ready" && remote.durationSeconds > 0) {
      await db.from("videos").update({ upload_status: "ready", duration_seconds: remote.durationSeconds }).eq("id", videoId);
      // an unfinished viewing of a replaced file starts again against the new length
      await db.from("viewing_sessions")
        .update({ duration_seconds: remote.durationSeconds, covered: "{}", covered_seconds: 0, position_seconds: 0 })
        .eq("video_id", videoId).eq("status", "active").neq("duration_seconds", remote.durationSeconds);
    } else if (remote.state === "failed") {
      await db.from("videos").update({ upload_status: "failed", is_published: false }).eq("id", videoId);
    }
  } catch (error) {
    console.error("refreshUploadStatus failed", error instanceof Error ? error.message : error);
  }
  revalidatePath(`/admin/videos/${videoId}`);
}

export async function setPublished(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = z.object({ id: uuidField, publish: z.enum(["true", "false"]) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "Invalid request." };
  const publish = parsed.data.publish === "true";
  const { error } = await createAdminClient().from("videos").update({ is_published: publish }).eq("id", parsed.data.id);
  if (error) {
    return {
      ok: false,
      message: publish ? "Upload the video and wait until processing finishes before publishing." : "The video couldn’t be unpublished.",
    };
  }
  revalidatePath("/", "layout");
  return { ok: true, message: publish ? "The video is now on sale." : "The video is hidden. Existing buyers keep access." };
}

/** Sold videos are archived so buyers keep lifetime access; unsold ones are deleted. */
export async function deleteVideo(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = uuidField.safeParse(form.get("id"));
  if (!id.success) return { ok: false, message: "Invalid request." };
  const db = createAdminClient();
  const { data: video } = await db
    .from("videos").select("bunny_video_id, preview_bunny_video_id, thumbnail_path").eq("id", id.data).maybeSingle();
  if (!video) return { ok: false, message: "This video no longer exists." };

  const history = await db.from("payments").select("id", { count: "exact", head: true }).eq("video_id", id.data);
  if (history.error) return { ok: false, message: "Nothing was changed. Please try again." };

  if (history.count) {
    const { error } = await db.from("videos")
      .update({ is_published: false, is_featured: false, archived_at: new Date().toISOString() }).eq("id", id.data);
    if (error) return { ok: false, message: "The video couldn’t be archived." };
  } else {
    const { error } = await db.from("videos").delete().eq("id", id.data);
    if (error) return { ok: false, message: "The video couldn’t be deleted." };
    for (const bunnyId of [video.bunny_video_id, video.preview_bunny_video_id]) {
      if (bunnyId && isBunnyConfigured()) {
        await deleteBunnyVideo(bunnyId).catch((e) => console.error("Bunny delete failed", bunnyId, e.message));
      }
    }
    if (video.thumbnail_path) await db.storage.from("thumbnails").remove([video.thumbnail_path]);
  }
  revalidatePath("/", "layout");
  redirect(`/admin/videos?notice=${history.count ? "archived" : "deleted"}`);
}
