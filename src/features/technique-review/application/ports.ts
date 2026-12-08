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
