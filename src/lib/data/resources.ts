import "server-only";
import { isSupabaseConfigured } from "@/lib/env";
import { DEFAULT_RESOURCES, type Resource } from "@/lib/resources";
import { createClient } from "@/lib/supabase/server";

export async function listResources(): Promise<{ resources: Resource[]; error: boolean }> {
  if (!isSupabaseConfigured) return { resources: DEFAULT_RESOURCES, error: false };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("resources")
    .select("id, title, detail, file_path, file_size")
    .eq("is_published", true)
    .order("sort_order")
    .order("created_at");
  if (error) {
    console.error("listResources failed", error.message);
    return { resources: [], error: true };
  }
  return {
    error: false,
    resources: data.map((r) => ({
      id: r.id, title: r.title, detail: r.detail, filePath: r.file_path, fileSize: r.file_size,
    })),
  };
}
