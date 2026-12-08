import "server-only";

import { requireStaff } from "@/features/profiles/ui/require-staff";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { readEmails } from "./payment-data";

// What /admin/diario reads (odd/tasks/e14-wix-parity.md S3), always after the staff check: the latest
// session diaries of every student (RLS lets staff read every session).

export type DiaryEntry = {
  sessionId: string;
  student: string;
  completedAt: string;
  blockPosition: number;
  week: number;
  dayIndex: number;
  dayTitle: string;
  feeling: string | null;
  toImprove: string | null;
  rpe: number | null;
};

const RECENT_LIMIT = 50;

export async function loadDiaries(): Promise<DiaryEntry[]> {
  await requireStaff();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("workout_sessions")
    .select("id, user_id, completed_at, block_position, week, day_index, feeling, to_improve, session_rpe, day:workout_days(title)")
    .not("completed_at", "is", null)
    .or("feeling.not.is.null,to_improve.not.is.null,session_rpe.not.is.null")
    .order("completed_at", { ascending: false })
    .limit(RECENT_LIMIT);
  if (error) throw new Error(`Could not read the session diaries: ${error.message}`, { cause: error });
  const emails = await readEmails(data.map((row) => row.user_id));
  return data.map((row) => ({
    sessionId: row.id,
    student: emails.get(row.user_id) ?? "Cuenta eliminada",
    completedAt: row.completed_at as string,
    blockPosition: row.block_position,
    week: row.week,
    dayIndex: row.day_index,
    dayTitle: (row.day as unknown as { title: string } | null)?.title ?? `Día ${row.day_index}`,
    feeling: row.feeling,
    toImprove: row.to_improve,
    rpe: row.session_rpe === null ? null : Number(row.session_rpe),
  }));
}
