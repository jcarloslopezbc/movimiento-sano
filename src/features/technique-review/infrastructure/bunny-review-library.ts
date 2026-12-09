import "server-only";

import { createHash } from "node:crypto";

import { z } from "zod";

import type { ReviewVideoStore } from "../application/ports";

// The private Bunny Stream library of technique-review videos (odd/tasks/e15-technique-review.md
// S4), separate from the program library: its own id, API key and embed token key. The API key is
// server-only; the browser only receives a signed upload permission for one video
// (https://bunny.net/docs/stream/tus-resumable-uploads).

export type BunnyReviewEnv = { apiKey: string; libraryId: string; apiUrl: string; tusUrl: string; embedTokenKey: string | null };

const DEFAULT_API_URL = "https://video.bunnycdn.com";
const DEFAULT_TUS_URL = "https://video.bunnycdn.com/tusupload";
const TIMEOUT_MS = 10_000;
// How long the browser may keep uploading with one permission.
const UPLOAD_TTL_SECONDS = 2 * 60 * 60;

// Null when the review library is not configured: reviews then cannot receive videos.
export function readBunnyReviewEnv(source: Record<string, string | undefined> = process.env): BunnyReviewEnv | null {
  const libraryId = source.BUNNY_REVIEW_LIBRARY_ID?.trim();
  const apiKey = source.BUNNY_REVIEW_API_KEY?.trim();
  if (!libraryId || !apiKey) return null;
  return {
    apiKey,
    libraryId,
    apiUrl: (source.BUNNY_STREAM_API_URL?.trim() || DEFAULT_API_URL).replace(/\/+$/, ""),
    tusUrl: source.BUNNY_REVIEW_TUS_URL?.trim() || DEFAULT_TUS_URL,
    embedTokenKey: source.BUNNY_REVIEW_EMBED_TOKEN_KEY?.trim() || null,
  };
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

const createdSchema = z.object({ guid: z.string().min(1) });
const videoSchema = z.object({ guid: z.string().min(1), status: z.number().int() });

// Bunny video status: 0 created (nothing uploaded yet), 1 uploaded, 2 processing, 3 transcoding,
// 4 finished, 5 error, 6 upload failed.
function stateOf(status: number) {
  if (status === 5 || status === 6) return "failed" as const;
  return status >= 1 && status <= 4 ? ("uploaded" as const) : ("pending" as const);
}

export function createBunnyReviewLibrary(env: BunnyReviewEnv, fetchImpl: Fetch = fetch): ReviewVideoStore {
  const base = `${env.apiUrl}/library/${encodeURIComponent(env.libraryId)}/videos`;
  const headers = { AccessKey: env.apiKey, Accept: "application/json", "Content-Type": "application/json" };

  return {
    libraryId: env.libraryId,

    async createVideo(title) {
      const response = await fetchImpl(base, {
        method: "POST",
        headers,
        body: JSON.stringify({ title }),
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`Bunny could not create the review video (${response.status})`);
      const parsed = createdSchema.safeParse(await response.json());
      if (!parsed.success) throw new Error("Bunny answered the video creation with an unexpected body");
      return { videoId: parsed.data.guid, libraryId: env.libraryId };
    },

    uploadPermission(videoId, now) {
      const expiresAt = Math.floor(now.getTime() / 1000) + UPLOAD_TTL_SECONDS;
      const signature = createHash("sha256").update(`${env.libraryId}${env.apiKey}${expiresAt}${videoId}`).digest("hex");
      return { endpoint: env.tusUrl, libraryId: env.libraryId, videoId, expiresAt, signature };
    },

    async videoState(videoId) {
      const response = await fetchImpl(`${base}/${encodeURIComponent(videoId)}`, {
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.status === 404) return "missing";
      if (!response.ok) throw new Error(`Bunny could not read the review video (${response.status})`);
      const parsed = videoSchema.safeParse(await response.json());
      if (!parsed.success) throw new Error("Bunny answered the video read with an unexpected body");
      return stateOf(parsed.data.status);
    },

    async deleteVideo(videoId) {
      const response = await fetchImpl(`${base}/${encodeURIComponent(videoId)}`, {
        method: "DELETE",
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.status === 404) return "missing";
      if (!response.ok) throw new Error(`Bunny could not delete the review video (${response.status})`);
      return "deleted";
    },
  };
}
