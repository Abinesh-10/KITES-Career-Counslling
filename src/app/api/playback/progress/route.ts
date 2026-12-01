import { NextResponse } from "next/server";
import { z } from "zod";
import { studentRoute } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";

const seconds = z.number().finite().min(0).max(86_400);

const schema = z.object({
  sessionId: z.uuid(),
  leaseToken: z.uuid(),
  from: seconds,
  to: seconds,
  playing: z.boolean(),
});

export const POST = studentRoute(schema, async (input, viewer) => {
  const { data, error } = await createAdminClient().rpc("record_progress", {
    p_user_id: viewer.id,
    p_session_id: input.sessionId,
    p_lease_token: input.leaseToken,
    p_from_seconds: input.from,
    p_to_seconds: input.to,
    p_playing: input.playing,
  });
  if (error) throw new Error(error.message);
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
});
