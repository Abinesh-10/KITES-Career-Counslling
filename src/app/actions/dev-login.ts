"use server";

import { notFound, redirect } from "next/navigation";
import { isBuildingMode } from "@/lib/dev-login";
import { describeFailure, retryTransient } from "@/lib/retry";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/** Test accounts used only by building mode. Delete them before launch. */
const ACCOUNTS = {
  admin: { email: "building-admin@kites.test", name: "Building Mode Admin", next: "/admin" },
  student: { email: "building-student@kites.test", name: "Building Mode Student", next: "/dashboard" },
};

/**
 * Signs in without a password by redeeming a one-time token on the server. The
 * session is a real one, so Row Level Security behaves as it normally would.
 */
export async function buildingModeSignIn(form: FormData) {
  // Server Actions are public HTTP endpoints: refuse before doing anything
  if (!(await isBuildingMode())) notFound();
  const role = form.get("role") === "admin" ? "admin" : "student";
  const account = ACCOUNTS[role];
  const db = createAdminClient();

  // created on first use, with no password; no email is sent
  const created = await retryTransient(() => db.auth.admin.createUser({
    email: account.email,
    email_confirm: true,
    user_metadata: { full_name: account.name, accepted_terms: "true" },
  }));
  if (created.error && created.error.code !== "email_exists") {
    throw new Error(`Building mode couldn’t create its account. ${describeFailure(created.error)}`);
  }

  const visitor = await createClient();
  // a token works once, so every attempt asks for a new one
  const session = await retryTransient(async () => {
    const link = await db.auth.admin.generateLink({ type: "magiclink", email: account.email });
    if (link.error) return { error: link.error };

    const profile = await db.from("profiles").update({ role }).eq("id", link.data.user.id);
    if (profile.error) throw new Error(`Building mode couldn’t set the role: ${profile.error.message}`);

    return visitor.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: "email" });
  });
  if (session.error) throw new Error(`Building mode sign-in failed. ${describeFailure(session.error)}`);
  redirect(account.next);
}
