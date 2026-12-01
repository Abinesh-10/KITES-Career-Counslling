/** Only allows same-site relative paths, preventing open redirects. */
export function safeNextPath(value: unknown, fallback = "/dashboard") {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;
  // browsers treat backslashes and control characters loosely in URLs
  if (/[\\\u0000-\u001f]/.test(value)) return fallback;
  return value;
}
