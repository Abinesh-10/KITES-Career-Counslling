import "server-only";
import { cache } from "react";
import { SAMPLE_VIDEOS } from "@/lib/data/samples";
import { isSupabaseConfigured, publicEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export type VideoSummary = {
  id: string;
  slug: string;
  title: string;
  description: string;
  pricePaise: number;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
  previewEnabled: boolean;
  isPublished: boolean;
  /** an illustrative listing shown only while no database is connected */
  isSample?: boolean;
  category: { slug: string; code: string; name: string };
};

export const VIDEO_COLUMNS =
  "id, slug, title, description, price_paise, duration_seconds, thumbnail_path, preview_enabled, is_published, category:categories!inner(slug, code, name)";

export const thumbnailUrl = (path: string | null) =>
  path ? `${publicEnv.supabaseUrl}/storage/v1/object/public/thumbnails/${path}` : null;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped PostgREST row, narrowed here
export function toVideo(row: any): VideoSummary {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    pricePaise: row.price_paise,
    durationSeconds: row.duration_seconds,
    thumbnailUrl: thumbnailUrl(row.thumbnail_path),
    previewEnabled: row.preview_enabled,
    isPublished: row.is_published,
    category: row.category,
  };
}

export type CatalogResult = { videos: VideoSummary[]; error: boolean };

export async function listVideos(
  options: { categorySlug?: string; featuredOnly?: boolean; limit?: number } = {},
): Promise<CatalogResult> {
  if (!isSupabaseConfigured) {
    const videos = options.featuredOnly
      ? []
      : SAMPLE_VIDEOS.filter((v) => !options.categorySlug || v.category.slug === options.categorySlug);
    return { videos, error: false };
  }
  const supabase = await createClient();
  let query = supabase
    .from("videos")
    .select(VIDEO_COLUMNS)
    .eq("is_published", true)
    .is("archived_at", null)
    .order("created_at", { ascending: true });
  if (options.categorySlug) query = query.eq("category.slug", options.categorySlug);
  if (options.featuredOnly) query = query.eq("is_featured", true);
  if (options.limit) query = query.limit(options.limit);
  const { data, error } = await query;
  if (error) {
    console.error("listVideos failed", error.message);
    return { videos: [], error: true };
  }
  return { videos: data.map(toVideo), error: false };
}

// cached for the request, so the page title and the page itself share one query
export const getVideoBySlug = cache(async (slug: string): Promise<VideoSummary | null> => {
  if (!isSupabaseConfigured) return SAMPLE_VIDEOS.find((v) => v.slug === slug) ?? null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("videos").select(VIDEO_COLUMNS).eq("slug", slug).maybeSingle();
  if (error) throw new Error("Could not load this video.");
  return data ? toVideo(data) : null;
});

/** For each video the student owns: how many completed views remain. */
export async function getOwnedVideos(userId: string) {
  const owned = new Map<string, { remaining: number; canRepurchase: boolean }>();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("purchases")
    .select("video_id, views_allowed, views_used, repurchase_enabled")
    .eq("user_id", userId)
    .eq("status", "active");
  if (error) throw new Error("Could not load your purchases.");
  for (const row of data) {
    const previous = owned.get(row.video_id);
    owned.set(row.video_id, {
      remaining: (previous?.remaining ?? 0) + row.views_allowed - row.views_used,
      canRepurchase: (previous?.canRepurchase ?? true) && row.repurchase_enabled,
    });
  }
  return owned;
}
