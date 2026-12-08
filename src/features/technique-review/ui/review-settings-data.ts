import "server-only";

import { requireStaff } from "@/features/profiles/ui/require-staff";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import type { ReviewSettings } from "../domain/review-settings";
import { createReviewSettingsReader } from "../infrastructure/supabase-review-settings";

// What the settings section of /admin/revisiones shows, always after the staff check.
export async function loadReviewSettingsPage(): Promise<ReviewSettings | null> {
  await requireStaff();
  return createReviewSettingsReader(await createServerSupabase()).read();
}
