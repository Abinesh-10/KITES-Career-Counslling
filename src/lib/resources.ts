/** Downloadable student workbooks. Safe to import anywhere. */
export const MAX_PDF_BYTES = 15 * 1024 * 1024;
export const MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024;

export type Resource = { id: string; title: string; detail: string; filePath: string; fileSize: number | null };

/** The files shipped with the site, listed before a database is connected. */
export const DEFAULT_RESOURCES: Resource[] = (
  [
    ["know-yourself-workbook", "Know Yourself Workbook", "Interests, strengths and how you like to work."],
    ["stream-comparison-worksheet", "Stream Comparison Worksheet", "Put PCM, PCB, design and other options side by side."],
    ["course-college-comparison", "Course and College Comparison Sheet", "Record what you find for three shortlisted options."],
  ] as const
).map(([file, title, detail]) => ({ id: file, title, detail, filePath: `/resources/${file}.pdf`, fileSize: null }));

export const isPdf = (bytes: Uint8Array) => [0x25, 0x50, 0x44, 0x46, 0x2d].every((b, i) => bytes[i] === b); // "%PDF-"

export const formatFileSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** The message for a file over its limit, or "" when it fits. */
export function tooLarge(size: number, maxBytes: number, kind = "file") {
  if (size <= maxBytes) return "";
  // rounded up, so a file just over the limit never reads as equal to it
  const actual = Math.ceil((size / 1024 / 1024) * 10) / 10;
  return `This ${kind} is ${actual.toFixed(1)} MB. The limit is ${maxBytes / 1024 / 1024} MB, so choose a smaller one.`;
}

/** Files in storage are on another domain, so Supabase is asked to send them as downloads. */
export function resourceUrl(resource: { filePath: string; title: string }, supabaseUrl: string) {
  if (resource.filePath.startsWith("/")) return resource.filePath;
  const name = resource.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "kites-resource";
  return `${supabaseUrl}/storage/v1/object/public/resources/${encodeURIComponent(resource.filePath)}?download=${name}.pdf`;
}
