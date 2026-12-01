import "server-only";
import { isBunnyConfigured, serverEnv } from "@/lib/env.server";
import { bunnyEmbedToken, bunnyUploadSignature } from "@/lib/signatures";

const API = "https://video.bunnycdn.com";

function config() {
  if (!isBunnyConfigured()) throw new Error("Bunny Stream is not configured. See .env.example.");
  return serverEnv.bunny;
}

async function call(path: string, init: RequestInit = {}) {
  const { libraryId, apiKey } = config();
  const response = await fetch(`${API}/library/${libraryId}${path}`, {
    ...init,
    headers: { AccessKey: apiKey, Accept: "application/json", "Content-Type": "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok && !(init.method === "DELETE" && response.status === 404)) {
    throw new Error(`Bunny Stream request failed (${response.status}).`);
  }
  return response;
}

export async function createBunnyVideo(title: string): Promise<string> {
  const response = await call("/videos", { method: "POST", body: JSON.stringify({ title }) });
  const body = (await response.json()) as { guid?: string };
  if (!body.guid) throw new Error("Bunny Stream did not return a video id.");
  return body.guid;
}

export async function getBunnyVideo(videoId: string) {
  const response = await call(`/videos/${encodeURIComponent(videoId)}`);
  const body = (await response.json()) as { status: number; length: number; encodeProgress?: number };
  // Bunny status: 4 = finished, 5 = error, 6 = upload failed; others are in progress
  const state: "ready" | "failed" | "processing" =
    body.status === 4 ? "ready" : body.status === 5 || body.status === 6 ? "failed" : "processing";
  return { state, durationSeconds: Math.round(body.length || 0), encodeProgress: body.encodeProgress ?? 0 };
}

export async function deleteBunnyVideo(videoId: string) {
  await call(`/videos/${encodeURIComponent(videoId)}`, { method: "DELETE" });
}

/** Credentials that let the admin's browser upload one file straight to Bunny. */
export function createUploadTicket(videoId: string) {
  const { libraryId, apiKey } = config();
  const expires = Math.floor(Date.now() / 1000) + 6 * 60 * 60;
  return {
    endpoint: `${API}/tusupload`,
    headers: {
      AuthorizationSignature: bunnyUploadSignature(libraryId, apiKey, expires, videoId),
      AuthorizationExpire: String(expires),
      VideoId: videoId,
      LibraryId: libraryId,
    },
  };
}

/**
 * Short-lived signed player URL. Only call this after the viewer has been
 * authorised (or for a public preview clip).
 */
export function signedEmbedUrl(videoId: string, lifetimeSeconds: number) {
  const { libraryId, signingKey } = config();
  const expires = Math.floor(Date.now() / 1000) + lifetimeSeconds;
  const query = new URLSearchParams({
    token: bunnyEmbedToken(signingKey, videoId, expires),
    expires: String(expires),
    autoplay: "false",
    preload: "false",
    // the platform restores the saved position itself
    rememberPosition: "false",
  });
  return `https://player.mediadelivery.net/embed/${libraryId}/${videoId}?${query}`;
}

/** Long enough to watch once with pauses; reopening the page issues a new URL. */
export const playbackLifetime = (durationSeconds: number) =>
  Math.min(Math.max(durationSeconds * 2, 60 * 60), 6 * 60 * 60);
