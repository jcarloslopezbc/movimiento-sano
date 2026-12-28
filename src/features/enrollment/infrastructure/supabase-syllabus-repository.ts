import type { SupabaseClient } from "@supabase/supabase-js";

import { buildSyllabus, themeKey, type Syllabus, type SyllabusPosition } from "../domain/syllabus";

// Session-client reads for one program's syllabus (odd/tasks/program-syllabus.md T1, S6). RLS
// decides what she may read: `program_outline` lists her blocks only once she is enrolled, and
// `weeks.focus_md` comes back only for the blocks she has unlocked. Names only: never exercises,
// sets, videos or guidelines.

function fail(what: string, error: { message: string }): never {
  throw new Error(`Could not read ${what}: ${error.message}`, { cause: error });
}

type OutlineRow = { block_position: number; block_title: string; purchased: boolean; unlocked: boolean };

// The syllabus of a program she is enrolled in, or null when `program_outline` answers nothing:
// she has not bought it, or her purchase waits for its start date (a pre-sale) — the caller falls
// back to the storefront preview it already loaded, without any extra read here.
// `weeksPerBlock` comes from the storefront read (`programs.weeks_per_block`, readable by students
// for her enrolled programs); when it is unknown there, the programs table answers.
export async function readEnrolledSyllabus(
  supabase: SupabaseClient,
  program: { id: string; weeksPerBlock: number | null },
  position: SyllabusPosition | null,
): Promise<Syllabus | null> {
  const { data, error } = await supabase.rpc("program_outline", { program: program.id });
  if (error) fail("the program outline", error);
  const outline = (data ?? []) as OutlineRow[];
  if (outline.length === 0) return null;

  const [weeksPerBlock, unpublished, themes] = await Promise.all([
    readWeeksPerBlock(supabase, program),
    readUnpublishedWeeks(supabase, program.id),
    readWeekThemes(supabase, program.id),
  ]);
  return buildSyllabus({
    weeksPerBlock,
    blocks: outline.map((row) => ({ position: row.block_position, title: row.block_title, purchased: row.purchased, unlocked: row.unlocked })),
    unpublishedWeeks: unpublished,
    themes,
    position,
  });
}

// Weeks each block lasts. The storefront carries it for programs whose row she may read; a query
// covers the rare program whose row stayed closed.
async function readWeeksPerBlock(supabase: SupabaseClient, program: { id: string; weeksPerBlock: number | null }): Promise<number> {
  if (program.weeksPerBlock != null && program.weeksPerBlock > 0) return program.weeksPerBlock;
  const { data, error } = await supabase.from("programs").select("weeks_per_block").eq("id", program.id).maybeSingle();
  if (error) fail("the program's weeks per block", error);
  return ((data as { weeks_per_block: number | null } | null)?.weeks_per_block ?? 0) as number;
}

// The weeks of the program that are not published yet, so they say Próximamente (S3).
async function readUnpublishedWeeks(supabase: SupabaseClient, programId: string): Promise<{ blockPosition: number; week: number }[]> {
  const { data, error } = await supabase.rpc("program_unpublished_weeks", { program: programId });
  if (error) fail("the program's unpublished weeks", error);
  return ((data ?? []) as { block_position: number; week: number }[]).map((row) => ({ blockPosition: row.block_position, week: row.week }));
}

// The week themes she may read (`weeks.focus_md`), keyed by `themeKey`. RLS returns weeks only of
// the blocks she has unlocked, and the weeks table has no program column, so the read goes through
// her readable blocks first; themes of locked blocks never travel.
async function readWeekThemes(supabase: SupabaseClient, programId: string): Promise<Record<string, string>> {
  const { data, error } = await supabase.from("blocks").select("id, position").eq("program_id", programId);
  if (error) fail("the blocks of the program", error);
  const rows = (data ?? []) as { id: string; position: number }[];
  if (rows.length === 0) return {};
  const { data: weeks, error: weeksError } = await supabase.from("weeks").select("block_id, position, focus_md").in("block_id", rows.map((row) => row.id));
  if (weeksError) fail("the week themes", weeksError);
  const positionOf = new Map(rows.map((row) => [row.id, row.position]));
  const themes: Record<string, string> = {};
  for (const week of (weeks ?? []) as { block_id: string; position: number; focus_md: string | null }[]) {
    const blockPosition = positionOf.get(week.block_id);
    if (blockPosition !== undefined && week.focus_md) themes[themeKey(blockPosition, week.position)] = week.focus_md;
  }
  return themes;
}
