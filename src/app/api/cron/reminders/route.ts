import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { purgeOldProofs } from "@/lib/data/upi";
import { sendReminders } from "@/lib/notify";

export const dynamic = "force-dynamic";

/**
 * Called once a day by the host's scheduler (vercel.json) to email reminders for tomorrow's sessions.
 * Vercel sends "Authorization: Bearer <CRON_SECRET>"; any other caller is refused.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const sent = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (!secret || sent.length !== expected.length || !timingSafeEqual(sent, expected)) {
    return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  }
  try {
    const reminders = await sendReminders();
    // the same daily visit also clears out old payment screenshots; a failure here must not hide the reminders
    const proofsDeleted = await purgeOldProofs().catch((error) => {
      console.error("Clearing old payment screenshots failed:", error instanceof Error ? error.message : error);
      return null;
    });
    return NextResponse.json({ ...reminders, proofsDeleted });
  } catch (error) {
    console.error("Reminders failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Reminders failed." }, { status: 500 });
  }
}
