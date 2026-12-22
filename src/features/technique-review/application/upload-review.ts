import { createServiceSupabase } from "@/shared/infrastructure/supabase/service";
import { sendStaffNotification } from "@/features/notifications/infrastructure/server-notifications";
import { reviewDueAt } from "../domain/deadline";
import { parseSubmission } from "../domain/submission";
import type { ReviewUploadRepository, ReviewVideoStore, UploadPermission } from "./ports";

type Deps = { repository: ReviewUploadRepository; videos: ReviewVideoStore };

export type PrepareUploadResult =
  | { status: "ready"; permission: UploadPermission }
  | { status: "unauthenticated" | "not_found" | "already_submitted" | "unavailable" };

// Step 1 of sending her video (odd/tasks/e15-technique-review.md S4): one video object in the
// private library per review, and a signed short-lived permission to upload it from the browser.
export async function prepareReviewUpload(
  deps: Deps,
  input: { userId: string | null; reviewId: string; now: Date },
): Promise<PrepareUploadResult> {
  if (!input.userId) return { status: "unauthenticated" };
  try {
    const review = await deps.repository.getOwn(input.userId, input.reviewId);
    if (!review) return { status: "not_found" };
    if (review.status !== "awaiting_upload") return { status: "already_submitted" };

    let videoId = review.videoId;
    if (videoId && ["failed", "missing"].includes(await deps.videos.videoState(videoId))) {
      // Bunny could not process the previous file (or it is gone): start over with a new video.
      const created = await deps.videos.createVideo(`Revisión ${review.id}`);
      if (!(await deps.repository.replaceVideo(review.id, videoId, created))) return { status: "unavailable" };
      videoId = created.videoId;
    }
    if (!videoId) {
      const created = await deps.videos.createVideo(`Revisión ${review.id}`);
      if (await deps.repository.attachVideo(review.id, created)) {
        videoId = created.videoId;
      } else {
        // Another request attached one first: use that one.
        console.error(`Review ${review.id} already had a video; orphan video ${created.videoId} left in the review library`);
        videoId = (await deps.repository.getOwn(input.userId, input.reviewId))?.videoId ?? null;
        if (!videoId) return { status: "unavailable" };
      }
    }
    return { status: "ready", permission: deps.videos.uploadPermission(videoId, input.now) };
  } catch (error) {
    console.error("Could not prepare the review upload", error);
    return { status: "unavailable" };
  }
}

export type SubmitReviewResult =
  | { status: "submitted"; dueAt: string }
  | { status: "invalid"; errors: { exercise?: "invalid"; note?: "invalid" } }
  | { status: "unauthenticated" | "not_found" | "already_submitted" | "not_uploaded" | "upload_failed" | "unavailable" };

// Step 2, after the browser finished uploading: checks with the library that the video arrived and
// sends the review to the coach with its deadline (S4, S5).
export async function submitReview(
  deps: Deps,
  input: { userId: string | null; reviewId: string; exercise: string; note: string; now: Date },
): Promise<SubmitReviewResult> {
  if (!input.userId) return { status: "unauthenticated" };
  const submission = parseSubmission({ exercise: input.exercise, note: input.note });
  if (!submission.ok) return { status: "invalid", errors: submission.errors };
  try {
    const review = await deps.repository.getOwn(input.userId, input.reviewId);
    if (!review) return { status: "not_found" };
    if (review.status !== "awaiting_upload") return { status: "already_submitted" };
    if (!review.videoId) return { status: "not_uploaded" };

    const state = await deps.videos.videoState(review.videoId);
    if (state === "failed") return { status: "upload_failed" };
    if (state !== "uploaded") return { status: "not_uploaded" };

    const dueAt = reviewDueAt(input.now);
    const sent = await deps.repository.submit(review.id, { ...submission.value, submittedAt: input.now, dueAt });
    if (sent) await noticeReviewSubmitted(input.userId, review.id, submission.value.exercise);
    return sent ? { status: "submitted", dueAt: dueAt.toISOString() } : { status: "already_submitted" };
  } catch (error) {
    console.error("Could not submit the review", error);
    return { status: "unavailable" };
  }
}

// The staff notice of a review waiting for an answer (push-notifications S2), sent only after the
// review moved to submitted, and never able to fail the submission. The dedup key is the review's
// id, and the student label is the account email /admin/revisiones shows for her row.
async function noticeReviewSubmitted(userId: string, reviewId: string, exercise: string): Promise<void> {
  try {
    const { data, error } = await createServiceSupabase().auth.admin.getUserById(userId);
    if (error) throw new Error(`Could not read the account of the submitted review: ${error.message}`, { cause: error });
    const student = data?.user?.email || userId;
    await sendStaffNotification({ kind: "staff.review_submitted", data: { student, exercise }, dedupKey: `review-submitted:${reviewId}` });
  } catch (error) {
    console.error("Could not record the submitted-review notice", error);
  }
}
