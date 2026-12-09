import type { SupabaseClient } from "@supabase/supabase-js";

import type { ExpiredVideoRepository } from "../application/ports";

// Service-role access to the retention functions (S7). Throws when storage fails.
export function createExpiredVideoRepository(service: SupabaseClient): ExpiredVideoRepository {
  return {
    async expired() {
      const { data, error } = await service.rpc("expired_technique_review_videos");
      if (error) throw new Error(`Could not list the expired review videos (${error.code})`);
      return ((data ?? []) as { review: string; video_id: string; library_id: string | null }[]).map((row) => ({
        reviewId: row.review,
        videoId: row.video_id,
        libraryId: row.library_id,
      }));
    },

    async markDeleted(reviewId) {
      const { error } = await service.rpc("mark_technique_review_video_deleted", { review: reviewId });
      if (error) throw new Error(`Could not mark the review video deleted (${error.code})`);
    },
  };
}
