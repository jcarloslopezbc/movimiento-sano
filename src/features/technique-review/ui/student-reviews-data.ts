import "server-only";

import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import type { ReviewSettings } from "../domain/review-settings";
import type { StudentReview } from "../domain/review";
import { readBunnyReviewEnv } from "../infrastructure/bunny-review-library";
import { reviewEmbedUrl } from "../infrastructure/review-embed";
import { createReviewSettingsReader } from "../infrastructure/supabase-review-settings";
import { createStudentReviewReader } from "../infrastructure/supabase-student-reviews";

// Her review with the signed player link of her video, when it still exists.
export type StudentReviewItem = StudentReview & { videoUrl: string | null };

export type StudentReviewsPage = { settings: ReviewSettings | null; reviews: StudentReviewItem[]; now: Date };

// What /app/revisiones shows: the offer and her own reviews. Null for a visitor (the proxy sends
// visitors to the login first).
export async function loadStudentReviews(): Promise<StudentReviewsPage | null> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (!userId) return null;
  const [settings, reviews] = await Promise.all([
    createReviewSettingsReader(supabase).read(),
    createStudentReviewReader(supabase).listOwn(userId),
  ]);
  const env = readBunnyReviewEnv();
  const now = new Date();
  return {
    settings,
    now,
    reviews: reviews.map((review) => ({ ...review, videoUrl: env && review.video ? reviewEmbedUrl(env, review.video, now) : null })),
  };
}

// Whether the home shows the link: the review is on sale or she already has reviews. The link is
// optional, so a failed read hides it instead of breaking the home.
export async function loadReviewLink(): Promise<boolean> {
  try {
    const page = await loadStudentReviews();
    return Boolean(page && (page.settings?.isActive || page.reviews.length > 0));
  } catch (error) {
    console.error("Could not decide whether to show the review link", error);
    return false;
  }
}
