import type { SupabaseClient } from "@supabase/supabase-js";

import type { StudentReviewReader } from "../application/ports";
import type { ReviewStatus } from "../domain/review";

// Reads her technique reviews through her own session (RLS: owner or staff read).
export function createStudentReviewReader(supabase: SupabaseClient): StudentReviewReader {
  return {
    async listOwn(userId) {
      const { data, error } = await supabase
        .from("technique_reviews")
        .select("id, status, paid_at, exercise, submitted_at, due_at, answer, answered_at")
        .eq("user_id", userId)
        .order("paid_at", { ascending: false });
      if (error) throw new Error(`Could not read the reviews (${error.code})`);
      return data.map((row) => ({
        id: row.id,
        status: row.status as ReviewStatus,
        paidAt: row.paid_at,
        exercise: row.exercise,
        submittedAt: row.submitted_at,
        dueAt: row.due_at,
        answer: row.answer,
        answeredAt: row.answered_at,
      }));
    },
  };
}
