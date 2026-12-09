import type { SupabaseClient } from "@supabase/supabase-js";

import type { ReviewAnswerRepository } from "../application/ports";
import type { InboxReview } from "../domain/review";

const COLUMNS = "id, user_id, exercise, note, submitted_at, due_at, answer, answered_at, video_provider_id, video_library_id, video_deleted_at";
const RECENT_ANSWERED = 20;

type Row = {
  id: string;
  user_id: string;
  exercise: string;
  note: string | null;
  submitted_at: string;
  due_at: string;
  answer: string | null;
  answered_at: string | null;
  video_provider_id: string | null;
  video_library_id: string | null;
  video_deleted_at: string | null;
};

async function emailsOf(supabase: SupabaseClient, ids: string[]): Promise<Map<string, string>> {
  const emails = new Map<string, string>();
  if (ids.length === 0) return emails;
  const { data, error } = await supabase.rpc("user_emails", { ids: [...new Set(ids)] });
  if (error) throw new Error(`Could not read emails (${error.code})`);
  for (const row of (data ?? []) as { user_id: string; email: string }[]) emails.set(row.user_id, row.email);
  return emails;
}

// The coach's inbox through the staff session (RLS: staff read every review): reviews waiting for
// an answer, closest deadline first, and the latest answered ones.
export async function readCoachInbox(supabase: SupabaseClient): Promise<{ pending: InboxReview[]; answered: InboxReview[] }> {
  const [pending, answered] = await Promise.all([
    supabase.from("technique_reviews").select(COLUMNS).eq("status", "submitted").order("due_at", { ascending: true }),
    supabase.from("technique_reviews").select(COLUMNS).eq("status", "answered").order("answered_at", { ascending: false }).limit(RECENT_ANSWERED),
  ]);
  if (pending.error) throw new Error(`Could not read the review inbox (${pending.error.code})`);
  if (answered.error) throw new Error(`Could not read the answered reviews (${answered.error.code})`);
  const rows = [...(pending.data as Row[]), ...(answered.data as Row[])];
  const emails = await emailsOf(supabase, rows.map((row) => row.user_id));
  const toInbox = (row: Row): InboxReview => ({
    id: row.id,
    studentEmail: emails.get(row.user_id) ?? row.user_id,
    exercise: row.exercise,
    note: row.note,
    submittedAt: row.submitted_at,
    dueAt: row.due_at,
    answer: row.answer,
    answeredAt: row.answered_at,
    video:
      row.video_provider_id && row.video_library_id && !row.video_deleted_at
        ? { id: row.video_provider_id, libraryId: row.video_library_id }
        : null,
  });
  return { pending: (pending.data as Row[]).map(toInbox), answered: (answered.data as Row[]).map(toInbox) };
}

// Answers through answer_technique_review (staff only, once, only a submitted review).
export function createReviewAnswerRepository(supabase: SupabaseClient): ReviewAnswerRepository {
  return {
    async answer(reviewId, answer) {
      const { error } = await supabase.rpc("answer_technique_review", { review: reviewId, answer_text: answer });
      if (!error) return "ok";
      // P0001: the review is not waiting for an answer (already answered, or no video yet).
      if (error.code === "P0001") return "not_submitted";
      throw new Error(`Could not answer the review (${error.code})`);
    },

    async recipient(reviewId) {
      const { data, error } = await supabase.from("technique_reviews").select("user_id, exercise").eq("id", reviewId).maybeSingle();
      if (error) throw new Error(`Could not read the review (${error.code})`);
      if (!data) return null;
      const email = (await emailsOf(supabase, [data.user_id])).get(data.user_id);
      return email ? { email, exercise: data.exercise ?? "Revisión de técnica" } : null;
    },
  };
}
