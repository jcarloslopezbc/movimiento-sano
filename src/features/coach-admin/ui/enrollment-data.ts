import "server-only";

import { requireStaff } from "@/features/profiles/ui/require-staff";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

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
  unlockOffset: number;
};

type RawEnrollment = {
  id: string;
  user_id: string;
  status: EnrollmentStatus;
  starts_on: string;
  ends_on: string | null;
  source: EnrollmentRow["source"];
  unlock_offset: number;
  block_from: number | null;
  block_to: number | null;
  programs: { title: string } | null;
};

const LIMIT = 200;

export async function loadEnrollmentsPage(): Promise<{ enrollments: EnrollmentRow[]; programs: { id: string; title: string }[] }> {
  await requireStaff();
  const supabase = await createServerSupabase();
  const [enrollments, programs] = await Promise.all([
    supabase
      .from("enrollments")
      .select("id, user_id, status, starts_on, ends_on, source, unlock_offset, block_from, block_to, programs(title)")
      .order("created_at", { ascending: false })
      .limit(LIMIT),
    supabase.from("programs").select("id, title").order("title"),
  ]);
  if (enrollments.error) throw new Error(`Could not list enrollments: ${enrollments.error.message}`, { cause: enrollments.error });
  if (programs.error) throw new Error(`Could not list programs: ${programs.error.message}`, { cause: programs.error });
  const raw = enrollments.data as unknown as RawEnrollment[];
  const emails = await readEmails(raw.map((row) => row.user_id));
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
      unlockOffset: row.unlock_offset,
    })),
    programs: programs.data as { id: string; title: string }[],
  };
}
