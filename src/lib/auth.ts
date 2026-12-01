import "server-only";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export type Viewer = {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: "student" | "admin";
};

/**
 * The signed-in user. getClaims checks the session token's signature (not just
 * that a cookie exists) without a network call when the project signs tokens
 * with an asymmetric key, and asks Supabase Auth otherwise. A token stays
 * valid until it expires, even if the session was ended elsewhere. The role is
 * read from the database every time.
 */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  if (!isSupabaseConfigured) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;
  if (!user) return null;
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, phone, role")
    .eq("id", user.sub)
    .maybeSingle();
  if (!profile) return null;
  return {
    id: user.sub,
    email: user.email ?? "",
    fullName: profile.full_name,
    phone: profile.phone,
    role: profile.role,
  };
});

export async function requireUser(next = "/dashboard"): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${encodeURIComponent(next)}`);
  return viewer;
}

/** Non-admins get a 404 so the panel is not advertised to them. */
export async function requireAdmin(): Promise<Viewer> {
  const viewer = await requireUser("/admin");
  if (viewer.role !== "admin") notFound();
  return viewer;
}
