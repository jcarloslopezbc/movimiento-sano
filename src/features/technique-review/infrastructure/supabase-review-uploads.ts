import type { SupabaseClient } from "@supabase/supabase-js";

import type { OwnReview, ReviewUploadRepository } from "../application/ports";

// Reads her review through her own session (RLS: owner only). The upload steps run on the server's
// service client through fixed functions that apply only in the expected state (students have no
// write grants).
export function createReviewUploadRepository(own: SupabaseClient, service: SupabaseClient): ReviewUploadRepository {
  return {
    async getOwn(userId, reviewId) {
      const { data, error } = await own
        .from("technique_reviews")
        .select("id, status, video_provider_id")
        .eq("id", reviewId)
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error(`Could not read the review (${error.code})`);
      return data ? { id: data.id, status: data.status as OwnReview["status"], videoId: data.video_provider_id } : null;
    },

    async attachVideo(reviewId, video) {
      const { data, error } = await service.rpc("attach_technique_review_video", {
        review: reviewId,
        video_id: video.videoId,
        library_id: video.libraryId,
      });
      if (error) throw new Error(`Could not attach the review video (${error.code})`);
      return data === true;
    },

    async replaceVideo(reviewId, oldVideoId, video) {
      const { data, error } = await service.rpc("replace_technique_review_video", {
        review: reviewId,
        old_video_id: oldVideoId,
        new_video_id: video.videoId,
        library_id: video.libraryId,
      });
      if (error) throw new Error(`Could not replace the review video (${error.code})`);
      return data === true;
    },

    async submit(reviewId, submission) {
      const { data, error } = await service.rpc("submit_technique_review", {
        review: reviewId,
        exercise_name: submission.exercise,
        student_note: submission.note,
        sent_at: submission.submittedAt.toISOString(),
        due: submission.dueAt.toISOString(),
      });
      if (error) throw new Error(`Could not submit the review (${error.code})`);
      return data === true;
    },
  };
}
