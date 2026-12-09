import "server-only";

import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import type { ReviewSettings } from "../domain/review-settings";
import type { StudentReview } from "../domain/review";
import { createReviewSettingsReader } from "../infrastructure/supabase-review-settings";
import { createStudentReviewReader } from "../infrastructure/supabase-student-reviews";

export type StudentReviewsPage = { settings: ReviewSettings | null; reviews: StudentReview[] };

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
  return { settings, reviews };
}

// Whether the home shows the link: the review is on sale or she already has reviews.
export async function loadReviewLink(): Promise<boolean> {
  const page = await loadStudentReviews();
  return Boolean(page && (page.settings?.isActive || page.reviews.length > 0));
}
