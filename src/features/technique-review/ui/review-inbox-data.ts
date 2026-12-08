import "server-only";

import { requireStaff } from "@/features/profiles/ui/require-staff";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import type { InboxReview } from "../domain/review";
import { readBunnyReviewEnv } from "../infrastructure/bunny-review-library";
import { reviewEmbedUrl } from "../infrastructure/review-embed";
import { readCoachInbox } from "../infrastructure/supabase-coach-reviews";

export type InboxItem = InboxReview & { videoUrl: string | null };

export type ReviewInbox = { pending: InboxItem[]; answered: InboxItem[]; now: Date };

// The inbox of /admin/revisiones (S4-S6), always after the staff check.
export async function loadReviewInbox(): Promise<ReviewInbox> {
  await requireStaff();
  const inbox = await readCoachInbox(await createServerSupabase());
  const env = readBunnyReviewEnv();
  const now = new Date();
  const withVideo = (review: InboxReview): InboxItem => ({ ...review, videoUrl: env && review.video ? reviewEmbedUrl(env, review.video, now) : null });
  return { pending: inbox.pending.map(withVideo), answered: inbox.answered.map(withVideo), now };
}
