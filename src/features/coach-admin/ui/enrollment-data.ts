import "server-only";

import { requireStaff } from "@/features/profiles/ui/require-staff";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import type { Position } from "@/features/workout-session/domain/today";

import { readEmails } from "./payment-data";
import type { EnrollmentStatus } from "./enrollment-validation";

// What /admin/inscripciones reads, always after the staff check.

export type EnrollmentRow = {
  id: string;
  student: string;
  program: string;
  blockFrom: number | null;
  blockTo: number | null;
  status: EnrollmentStatus;
  startsOn: string;
  endsOn: string | null;
  source: "stripe" | "manual" | "transfer" | "membership";
  // The blocks it bought (the whole program: 1..its block count), for the coach's selector.
  // `weeksPerBlock`: the weeks each block of the program has (4 or 8), for the week selector.
  range: { first: number; last: number; weeksPerBlock: number };
  // Where the student is, when this enrollment holds her current block (odd/tasks/e21-week-by-completion.md S2, S7).
  position: Position | null;
  // Her latest moves in this program: her button (with the days she skipped and why) or a coach's (S5, S7).
  advances: WeekAdvance[];
};

export type WeekAdvance = {
  at: string;
  from: Position | null;
  to: Position;
  missingDays: number[];
  reason: string | null;
  kind: "student" | "coach";
};

type RawAdvance = {
  user_id: string;
  program_id: string;
  created_at: string;
  from_block: number | null;
  from_week: number | null;
  to_block: number;
  to_week: number;
  missing_days: number[];
  reason: string | null;
  kind: WeekAdvance["kind"];
};

const ADVANCES_SHOWN = 5;

type RawEnrollment = {
  id: string;
  user_id: string;
  status: EnrollmentStatus;
  starts_on: string;
  ends_on: string | null;
  source: EnrollmentRow["source"];
  program_id: string;
  block_from: number | null;
  block_to: number | null;
  programs: { title: string; weeks_per_block: number } | null;
};

const LIMIT = 200;

export async function loadEnrollmentsPage(): Promise<{ enrollments: EnrollmentRow[]; programs: { id: string; title: string }[] }> {
  await requireStaff();
  const supabase = await createServerSupabase();
  const [enrollments, programs] = await Promise.all([
    supabase
      .from("enrollments")
      .select("id, user_id, program_id, status, starts_on, ends_on, source, block_from, block_to, programs(title, weeks_per_block)")
      .order("created_at", { ascending: false })
      .limit(LIMIT),
    supabase.from("programs").select("id, title").order("title"),
  ]);
  if (enrollments.error) throw new Error(`Could not list enrollments: ${enrollments.error.message}`, { cause: enrollments.error });
  if (programs.error) throw new Error(`Could not list programs: ${programs.error.message}`, { cause: programs.error });
  const raw = enrollments.data as unknown as RawEnrollment[];
  const [emails, extras] = await Promise.all([readEmails(raw.map((row) => row.user_id)), readPositions(supabase, raw)]);
  return {
    enrollments: raw.map((row) => ({
      id: row.id,
      student: emails.get(row.user_id) ?? row.user_id,
      program: row.programs?.title ?? "Programa",
      blockFrom: row.block_from,
      blockTo: row.block_to,
      status: row.status,
      startsOn: row.starts_on,
      endsOn: row.ends_on,
      source: row.source,
      range: { first: row.block_from ?? 1, last: row.block_to ?? extras.blockCounts.get(row.program_id) ?? 1, weeksPerBlock: row.programs?.weeks_per_block ?? 4 },
      position: extras.positions.get(row.id) ?? null,
      advances: extras.advances.get(`${row.user_id}|${row.program_id}`) ?? [],
    })),
    programs: programs.data as { id: string; title: string }[],
  };
}

// Block counts, current positions (by the enrollment holding them) and latest advances, each in one call.
async function readPositions(supabase: Awaited<ReturnType<typeof createServerSupabase>>, rows: RawEnrollment[]) {
  const pairs = [...new Map(rows.map((row) => [`${row.user_id}|${row.program_id}`, row])).values()];
  const programIds = [...new Set(rows.map((row) => row.program_id))];
  const userIds = [...new Set(rows.map((row) => row.user_id))];
  if (rows.length === 0) return { blockCounts: new Map<string, number>(), positions: new Map<string, Position>(), advances: new Map<string, WeekAdvance[]>() };
  const [counts, positions, advances] = await Promise.all([
    supabase.rpc("program_block_counts", { programs: programIds }),
    supabase.rpc("program_positions_of", { targets: pairs.map((row) => row.user_id), programs: pairs.map((row) => row.program_id) }),
    supabase
      .from("week_advances")
      .select("user_id, program_id, created_at, from_block, from_week, to_block, to_week, missing_days, reason, kind")
      .in("user_id", userIds)
      .order("created_at", { ascending: false })
      .limit(LIMIT * ADVANCES_SHOWN),
  ]);
  if (counts.error) throw new Error(`Could not count the program blocks: ${counts.error.message}`, { cause: counts.error });
  if (positions.error) throw new Error(`Could not read the program positions: ${positions.error.message}`, { cause: positions.error });
  if (advances.error) throw new Error(`Could not read the week advances: ${advances.error.message}`, { cause: advances.error });
  const byAdvance = new Map<string, WeekAdvance[]>();
  for (const row of advances.data as RawAdvance[]) {
    const key = `${row.user_id}|${row.program_id}`;
    const list = byAdvance.get(key) ?? [];
    if (list.length >= ADVANCES_SHOWN) continue;
    list.push({
      at: row.created_at,
      from: row.from_block === null || row.from_week === null ? null : { blockPosition: row.from_block, weekInBlock: row.from_week },
      to: { blockPosition: row.to_block, weekInBlock: row.to_week },
      missingDays: row.missing_days,
      reason: row.reason,
      kind: row.kind,
    });
    byAdvance.set(key, list);
  }
  return {
    blockCounts: new Map((counts.data as { program_id: string; block_count: number }[]).map((row) => [row.program_id, row.block_count])),
    positions: new Map(
      (positions.data as { block_position: number; week: number; enrollment_id: string }[]).map((row) => [row.enrollment_id, { blockPosition: row.block_position, weekInBlock: row.week }]),
    ),
    advances: byAdvance,
  };
}
