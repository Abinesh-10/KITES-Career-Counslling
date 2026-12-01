import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, studentRoute } from "@/lib/api";
import { playbackLifetime, signedEmbedUrl } from "@/lib/bunny";
import { isAdminDbConfigured, isBunnyConfigured } from "@/lib/env.server";
import { createAdminClient } from "@/lib/supabase/admin";

const schema = z.object({
  videoId: z.uuid(),
  deviceId: z.string().min(8).max(64),
  takeover: z.boolean().default(false),
  allowNewView: z.boolean().default(false),
});

const REFUSALS: Record<string, [number, string]> = {
  not_purchased: [403, "You haven’t purchased this video."],
  no_views_left: [403, "You have completed both viewings of this video."],
  unavailable: [409, "This video is temporarily unavailable. Your viewings are unaffected."],
  confirm_new_view: [409, "Confirm to begin a new viewing."],
  in_use: [409, "This viewing is open on another device or tab."],
  start_limit: [429, "This viewing has been reopened too many times. Please contact KITES to reset it."],
};

export const POST = studentRoute(schema, async (input, viewer) => {
  if (!isBunnyConfigured() || !isAdminDbConfigured()) {
    return jsonError(503, "Video playback has not been set up yet.", "not_configured");
  }
  const { data, error } = await createAdminClient().rpc("start_playback", {
    p_user_id: viewer.id,
    p_video_id: input.videoId,
    p_device_id: input.deviceId,
    p_takeover: input.takeover,
    p_allow_new: input.allowNewView,
  });
  if (error) throw new Error(error.message);

  if (data.result !== "ok") {
    const [status, message] = REFUSALS[data.result] ?? [409, "Playback isn’t available."];
    return jsonError(status, message, data.result);
  }

  // the signed URL is issued only here, after the database has authorised it
  return NextResponse.json(
    {
      sessionId: data.session_id,
      leaseToken: data.lease_token,
      embedUrl: signedEmbedUrl(data.bunny_video_id, playbackLifetime(data.duration_seconds)),
      positionSeconds: Number(data.position_seconds),
      durationSeconds: data.duration_seconds,
      coveredSeconds: data.covered_seconds,
      requiredSeconds: data.required_seconds,
      viewNumber: data.view_number,
      viewsAllowed: data.views_allowed,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
});
