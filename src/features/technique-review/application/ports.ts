import type { StudentReview } from "../domain/review";
import type { ReviewSettings } from "../domain/review-settings";

// Reads the single settings row (any signed-in user).
export interface ReviewSettingsReader {
  read(): Promise<ReviewSettings | null>;
}

// Writes the single settings row (staff only, enforced by RLS).
export interface ReviewSettingsWriter {
  write(settings: ReviewSettings): Promise<"ok" | "failed">;
}

// Starts a hosted card checkout for one review (Stripe, through the enrollment gateway).
export interface ReviewCheckoutGateway {
  createReviewCheckoutSession(request: { userId: string; priceMxn: number; successUrl: string; cancelUrl: string }): Promise<{ url: string }>;
}

// Her own reviews, newest first (RLS: owner only). Throws when storage fails.
export interface StudentReviewReader {
  listOwn(userId: string): Promise<StudentReview[]>;
}

// Signed, short-lived permission for the browser to upload one video straight to the private
// review library (Bunny TUS).
export type UploadPermission = { endpoint: string; libraryId: string; videoId: string; expiresAt: number; signature: string };

export type ReviewVideoState = "missing" | "pending" | "uploaded" | "failed";

// The private review library (Bunny Stream, S4). Throws when the provider is unavailable.
export interface ReviewVideoStore {
  // The library this store writes to; videos stored elsewhere are never touched.
  readonly libraryId: string;
  createVideo(title: string): Promise<{ videoId: string; libraryId: string }>;
  uploadPermission(videoId: string, now: Date): UploadPermission;
  videoState(videoId: string): Promise<ReviewVideoState>;
  // "missing" when the library no longer has it.
  deleteVideo(videoId: string): Promise<"deleted" | "missing">;
}

export type OwnReview = { id: string; status: "awaiting_upload" | "submitted" | "answered"; videoId: string | null };

// Upload steps of her review. `getOwn` reads through her session (RLS); the writes run on the
// server's service client and apply only in the expected state. Throws when storage fails.
export interface ReviewUploadRepository {
  getOwn(userId: string, reviewId: string): Promise<OwnReview | null>;
  // Sets the video once, while the review waits for it; false when it already has one.
  attachVideo(reviewId: string, video: { videoId: string; libraryId: string }): Promise<boolean>;
  // Swaps a failed video for a new one while the review waits; false when it no longer has `oldVideoId`.
  replaceVideo(reviewId: string, oldVideoId: string, video: { videoId: string; libraryId: string }): Promise<boolean>;
  // Moves a waiting review with a video to submitted; false when it was not waiting.
  submit(reviewId: string, submission: { exercise: string; note: string | null; submittedAt: Date; dueAt: Date }): Promise<boolean>;
}

// Staff answer one submitted review (RLS + answer_technique_review). Throws when storage fails.
export interface ReviewAnswerRepository {
  answer(reviewId: string, answer: string): Promise<"ok" | "not_submitted">;
  // Who to tell the answer is ready; null when the account no longer exists.
  recipient(reviewId: string): Promise<{ email: string; exercise: string } | null>;
}

// Tells the student her answer is ready (S8). Throws when the email could not be sent.
export interface ReviewAnswerMailer {
  sendAnswerReady(message: { to: string; reviewId: string; exercise: string }): Promise<void>;
}

// Review videos past their retention (S7), read and marked through service-only functions.
export interface ExpiredVideoRepository {
  expired(): Promise<Array<{ reviewId: string; videoId: string; libraryId: string | null }>>;
  markDeleted(reviewId: string): Promise<void>;
}
