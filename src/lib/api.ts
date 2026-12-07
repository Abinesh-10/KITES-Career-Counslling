import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { getViewer, type Viewer } from "@/lib/auth";

export const jsonError = (status: number, message: string, code?: string) =>
  NextResponse.json({ error: message, code }, { status });

/** Browsers send Origin on cross-site POSTs; reject any that isn't this site. */
export function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Shared gate for signed-in JSON endpoints: origin, session and input shape. */
export function studentRoute<T extends z.ZodType>(
  schema: T,
  handler: (input: z.output<T>, viewer: Viewer) => Promise<Response>,
) {
  return async (request: Request) => {
    if (!isSameOrigin(request)) return jsonError(403, "Request blocked.");
    try {
      const viewer = await getViewer();
      if (!viewer) return jsonError(401, "Please log in again.", "signed_out");
      const parsed = schema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) return jsonError(400, "The request was not valid.");
      return await handler(parsed.data as z.output<T>, viewer);
    } catch (error) {
      console.error("API request failed", error instanceof Error ? error.message : error);
      return jsonError(500, "Something went wrong on our side. Please try again.");
    }
  };
}
