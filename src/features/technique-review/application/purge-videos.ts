import type { ExpiredVideoRepository, ReviewVideoStore } from "./ports";

// Deletes the videos answered more than 30 days ago (odd/tasks/e15-technique-review.md S7). A video
// is marked only after the library confirmed it is gone; a failed one stays for the next run.
export async function purgeExpiredVideos(deps: {
  repository: ExpiredVideoRepository;
  videos: Pick<ReviewVideoStore, "deleteVideo">;
}): Promise<{ deleted: number; failed: number }> {
  let deleted = 0;
  let failed = 0;
  for (const video of await deps.repository.expired()) {
    try {
      await deps.videos.deleteVideo(video.videoId);
      await deps.repository.markDeleted(video.reviewId);
      deleted += 1;
    } catch (error) {
      console.error(`Could not delete the video of review ${video.reviewId}`, error);
      failed += 1;
    }
  }
  return { deleted, failed };
}
