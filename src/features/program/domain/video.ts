// Videos the coach links to content (docs/technical-spec.md §4.1 `videos`, §7 Bunny picker).
// Pure helpers, no I/O.

// A video of the Bunny Stream library, as the picker lists it. `ready`: Bunny finished encoding
// it (status 4), so it can be played.
export type LibraryVideo = { guid: string; title: string; durationSeconds: number | null; ready: boolean; thumbnailFileName: string | null };

// A video already registered in `videos` and linked to a day or an exercise.
export type LinkedVideo = { id: string; title: string; durationSeconds: number | null };

// Bunny video ids are uuids; anything else never reaches the Bunny API.
export const BUNNY_GUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_QUERY_LENGTH = 100;

export function formatDuration(seconds: number | null): string {
  if (seconds === null) return "";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

// The picker's search box and page: text trimmed (at most 100 characters), page a whole number
// from 1 (anything else starts on page 1).
export function parseVideoSearch(rawQuery: unknown, rawPage: unknown): { query: string; page: number } {
  const query = typeof rawQuery === "string" ? rawQuery.trim().slice(0, MAX_QUERY_LENGTH) : "";
  const page = typeof rawPage === "string" && /^\d+$/.test(rawPage) && Number(rawPage) >= 1 ? Number(rawPage) : 1;
  return { query, page };
}
