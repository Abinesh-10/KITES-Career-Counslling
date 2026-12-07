import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, studentRoute } from "@/lib/api";
import { openOrder, openUpiOrder } from "@/lib/data/checkout";
import { getUpiSettings } from "@/lib/data/upi";
import { isAdminDbConfigured, isRazorpayConfigured } from "@/lib/env.server";
import { createAdminClient } from "@/lib/supabase/admin";

// "upi" is the manual fallback: the student pays the counsellor's UPI ID and an admin approves it
const schema = z.object({ videoId: z.uuid(), method: z.enum(["razorpay", "upi"]).default("razorpay") });

export const POST = studentRoute(schema, async ({ videoId, method }, viewer) => {
  const upi = method === "upi" ? await getUpiSettings() : null;
  if (!(method === "upi" ? upi : isRazorpayConfigured()) || !isAdminDbConfigured()) {
    return jsonError(503, "Online payment isn’t set up yet. Please try again later.", "not_configured");
  }
  const db = createAdminClient();
  // price and availability always come from the database, never from the request
  const { data: video, error } = await db
    .from("videos")
    .select("id, title, price_paise, is_published, archived_at")
    .eq("id", videoId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!video || !video.is_published || video.archived_at) return jsonError(404, "This video isn’t available to buy.");

  const owned = await db
    .from("purchases")
    .select("id", { count: "exact", head: true })
    .eq("user_id", viewer.id)
    .eq("video_id", videoId)
    .eq("status", "active")
    .eq("repurchase_enabled", false);
  if (owned.error) throw new Error(owned.error.message);
  if (owned.count) return jsonError(409, "You’ve already purchased this video. Find it in your dashboard.", "already_owned");

  const target = { kind: "video", videoId, amountPaise: video.price_paise, description: video.title } as const;
  return NextResponse.json(upi ? await openUpiOrder(viewer, target, upi) : await openOrder(viewer, target));
});
