/** Retrying Supabase Auth calls that fail for temporary reasons. */
export type AuthFailure = { name?: string; message?: string; status?: number } | null;

/** Gateway and server errors (including Cloudflare's 520 and 522) and dropped connections. */
export const isTransient = (error: AuthFailure) =>
  Boolean(error && (error.name === "AuthRetryableFetchError" || (error.status ?? 0) >= 500));

export async function retryTransient<T extends { error: AuthFailure }>(
  run: () => Promise<T>, attempts = 3, delayMs = 1000,
): Promise<T> {
  let result = await run();
  for (let used = 1; used < attempts && isTransient(result.error); used++) {
    await new Promise((resolve) => setTimeout(resolve, delayMs * used));
    result = await run();
  }
  return result;
}

/** Supabase often sends no readable message with a gateway error. */
export function describeFailure(error: NonNullable<AuthFailure>) {
  if (isTransient(error)) {
    return `Supabase didn’t respond properly (status ${error.status || "unknown"}). This is usually temporary: wait a minute and try again.`;
  }
  return `${error.message || "No reason given"} (status ${error.status || "unknown"})`;
}
