import { connection } from "next/server";

import { purgeExpiredVideos } from "@/features/technique-review/application/purge-videos";
import { createBunnyReviewLibrary, readBunnyReviewEnv } from "@/features/technique-review/infrastructure/bunny-review-library";
import { createExpiredVideoRepository } from "@/features/technique-review/infrastructure/supabase-expired-videos";
import { handleReviewVideoRetention } from "@/features/technique-review/ui/review-videos-cron";
import { createServiceSupabase } from "@/shared/infrastructure/supabase/service";

// Called daily by a Coolify scheduled task (docs/operations/technique-reviews.md) with
// `Authorization: Bearer $CRON_SECRET`. Without CRON_SECRET it refuses everything.
export async function GET(request: Request) {
  await connection();
  return handleReviewVideoRetention(request, {
    cronSecret: process.env.CRON_SECRET,
    async run() {
      const env = readBunnyReviewEnv();
      if (!env) throw new Error("Review videos cannot be deleted: set BUNNY_REVIEW_LIBRARY_ID and BUNNY_REVIEW_API_KEY");
      return purgeExpiredVideos({ repository: createExpiredVideoRepository(createServiceSupabase()), videos: createBunnyReviewLibrary(env) });
    },
  });
}
