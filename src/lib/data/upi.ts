import "server-only";
import { isAdminDbConfigured } from "@/lib/env.server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUpiId } from "@/lib/upi";

/** Screenshots show names and bank details, so they are deleted this long after a claim is checked. */
export const PROOF_KEEP_DAYS = 90;

/** Deletes old screenshots of checked claims (the claim record itself stays). Returns how many were removed. */
export async function purgeOldProofs() {
  const db = createAdminClient();
  const cutoff = new Date(Date.now() - PROOF_KEEP_DAYS * 86_400_000).toISOString();
  const { data, error } = await db.from("upi_claims").select("id, proof_path")
    .neq("status", "pending").not("proof_path", "is", null).lt("reviewed_at", cutoff).limit(200);
  if (error) throw new Error(error.message);
  if (!data.length) return 0;
  const removed = await db.storage.from("payment-proofs").remove(data.map((claim) => claim.proof_path as string));
  if (removed.error) throw new Error(removed.error.message);
  const cleared = await db.from("upi_claims").update({ proof_path: null }).in("id", data.map((claim) => claim.id));
  if (cleared.error) throw new Error(cleared.error.message);
  return data.length;
}

export type UpiSettings = { upiId: string; payeeName: string };

/** The counsellor's UPI details, or null while paying by UPI is not set up (or the database can't be reached). */
export async function getUpiSettings(): Promise<UpiSettings | null> {
  if (!isAdminDbConfigured()) return null;
  try {
    const { data } = await createAdminClient().from("app_settings").select("upi_id, upi_payee_name").single();
    const upiId = String(data?.upi_id ?? "").trim();
    return upiId && isUpiId(upiId) ? { upiId, payeeName: String(data?.upi_payee_name ?? "").trim() } : null;
  } catch {
    return null;
  }
}
