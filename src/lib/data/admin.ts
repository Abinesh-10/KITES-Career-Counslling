import "server-only";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

/** The service-role client, handed out only after the caller is proven an admin. */
export async function adminDb() {
  await requireAdmin();
  return createAdminClient();
}

/** Throws on a failed query so a broken read never looks like "no records". */
export function must<T>(result: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (result.error) throw new Error(`Database query failed: ${result.error.message}`);
  return result.data as NonNullable<T>;
}
