import "server-only";

import { z } from "zod";

import type { LibraryRead, VideoLibrary } from "../application/ports";
import type { LibraryVideo } from "../domain/video";

// VideoLibrary over the Bunny Stream API (https://bunny.net/docs/stream/api-reference.md):
// `GET /library/{libraryId}/videos` and `/videos/{videoId}`, authenticated with the library's API
// key in the `AccessKey` header. The key is server-only; it never reaches the browser or logs.

export type BunnyEnv = { apiKey: string; libraryId: string; apiUrl: string };

// Library of the client's videos (docs/technical-spec.md §1).
const DEFAULT_LIBRARY_ID = "79941";
const DEFAULT_API_URL = "https://video.bunnycdn.com";
const PAGE_SIZE = 20;
const TIMEOUT_MS = 10_000;
// Bunny's "Finished" status: encoded and playable.
const FINISHED = 4;

// Null when the server has no API key: the picker then says it is not configured.
export function readBunnyEnv(source: Record<string, string | undefined> = process.env): BunnyEnv | null {
  const apiKey = source.BUNNY_STREAM_API_KEY?.trim();
  if (!apiKey) return null;
  return {
    apiKey,
    libraryId: source.BUNNY_STREAM_LIBRARY_ID?.trim() || DEFAULT_LIBRARY_ID,
    apiUrl: (source.BUNNY_STREAM_API_URL?.trim() || DEFAULT_API_URL).replace(/\/+$/, ""),
  };
}

const videoSchema = z.object({
  guid: z.string().min(1),
  title: z.string().nullish(),
  length: z.number().int().nonnegative().nullish(),
  status: z.number().int(),
  thumbnailFileName: z.string().nullish(),
});

const pageSchema = z.object({
  totalItems: z.number().int().nonnegative(),
  currentPage: z.number().int().positive(),
  itemsPerPage: z.number().int().positive(),
  items: z.array(videoSchema).nullable(),
});

function toLibraryVideo(video: z.infer<typeof videoSchema>): LibraryVideo {
  return {
    guid: video.guid,
    // `videos.title` cannot be empty: an untitled upload shows its guid.
    title: video.title?.trim() || video.guid,
    durationSeconds: video.length ?? null,
    ready: video.status === FINISHED,
    thumbnailFileName: thumbnailFileName(video.thumbnailFileName),
  };
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

// A bare file name the `videos` check accepts; anything else means "Bunny's default cover", so an
// odd name never blocks linking the video.
function thumbnailFileName(raw: string | null | undefined): string | null {
  const name = raw?.trim();
  return name && name.length <= 200 && !/[/\\]/.test(name) ? name : null;
}

export function createBunnyVideoLibrary(env: BunnyEnv, fetchImpl: Fetch = fetch): VideoLibrary {
  async function request(path: string): Promise<{ status: "ok"; body: unknown } | { status: "not_found" | "unavailable" }> {
    try {
      const response = await fetchImpl(`${env.apiUrl}/library/${encodeURIComponent(env.libraryId)}${path}`, {
        headers: { AccessKey: env.apiKey, Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.status === 404) return { status: "not_found" };
      if (!response.ok) {
        console.error("Bunny Stream request failed", { path, status: response.status });
        return { status: "unavailable" };
      }
      return { status: "ok", body: await response.json() };
    } catch (error) {
      console.error("Bunny Stream request failed", { path, error: error instanceof Error ? error.message : String(error) });
      return { status: "unavailable" };
    }
  }

  function unexpected(path: string): { status: "unavailable" } {
    console.error("Bunny Stream answered with an unexpected body", { path });
    return { status: "unavailable" };
  }

  return {
    libraryId: env.libraryId,

    async search(query, page) {
      const params = new URLSearchParams({ page: String(page), itemsPerPage: String(PAGE_SIZE), search: query, orderBy: "date" });
      const path = `/videos?${params}`;
      const result = await request(path);
      if (result.status !== "ok") return { status: "unavailable" };
      const parsed = pageSchema.safeParse(result.body);
      if (!parsed.success) return unexpected(path);
      const { totalItems, currentPage, itemsPerPage, items } = parsed.data;
      return {
        status: "ok",
        videos: (items ?? []).map(toLibraryVideo),
        hasMore: currentPage * itemsPerPage < totalItems,
      } satisfies LibraryRead<{ videos: LibraryVideo[]; hasMore: boolean }>;
    },

    async get(guid) {
      const path = `/videos/${encodeURIComponent(guid)}`;
      const result = await request(path);
      if (result.status !== "ok") return { status: result.status };
      const parsed = videoSchema.safeParse(result.body);
      return parsed.success ? { status: "ok", video: toLibraryVideo(parsed.data) } : unexpected(path);
    },
  };
}
