import "server-only";
import { headers } from "next/headers";
import { devLoginAllowed } from "@/lib/dev-login-guard";
import { isSupabaseConfigured } from "@/lib/env";
import { isAdminDbConfigured } from "@/lib/env.server";

export async function isBuildingMode() {
  // checked first, so production never reads request headers for this
  if (process.env.NODE_ENV !== "development" || process.env.DEV_LOGIN !== "true") return false;
  if (!isSupabaseConfigured || !isAdminDbConfigured()) return false;
  const request = await headers();
  return devLoginAllowed({
    nodeEnv: process.env.NODE_ENV,
    flag: process.env.DEV_LOGIN,
    host: request.get("host"),
    forwardedHost: request.get("x-forwarded-host"),
    forwardedFor: request.get("x-forwarded-for"),
  });
}
