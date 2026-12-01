import "server-only";
import { cache } from "react";
import { DEFAULT_CATEGORIES } from "@/lib/brand";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export type Category = { slug: string; code: string; name: string; summary: string };

export const listCategories = cache(async (): Promise<Category[]> => {
  if (!isSupabaseConfigured) return DEFAULT_CATEGORIES;
  const supabase = await createClient();
  const { data, error } = await supabase.from("categories").select("slug, code, name, summary").order("sort_order").order("name");
  if (error) {
    console.error("listCategories failed", error.message);
    return DEFAULT_CATEGORIES;
  }
  return data;
});
