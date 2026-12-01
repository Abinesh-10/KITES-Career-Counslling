import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";
import { serverEnv } from "@/lib/env.server";

/**
 * Service-role client. It bypasses Row Level Security, so every caller must
 * authorise the user first (requireUser / requireAdmin) or verify a signature.
 */
export function createAdminClient() {
  if (!publicEnv.supabaseUrl || !serverEnv.serviceRoleKey) {
    throw new Error("Supabase service role is not configured. See .env.example.");
  }
  return createClient(publicEnv.supabaseUrl, serverEnv.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
