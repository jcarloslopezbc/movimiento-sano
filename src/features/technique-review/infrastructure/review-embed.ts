import "server-only";

import { embedUrl } from "@/features/workout-session/infrastructure/bunny-embed";

import type { ReviewVideo } from "../domain/review";
import type { BunnyReviewEnv } from "./bunny-review-library";

// Signed, expiring player link of a review video (S4), signed with the review library's own token
// key. Call only after an RLS-checked read (owner or staff).
export function reviewEmbedUrl(env: BunnyReviewEnv, video: ReviewVideo, now: Date = new Date()): string {
  return embedUrl({ libraryId: env.libraryId, tokenKey: env.embedTokenKey }, video.id, now, video.libraryId);
}
