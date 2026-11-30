import "server-only";

import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";

import type { ContentRepository, WriteOutcome } from "../application/ports";
import type { Block, BlockInput, Program, ProgramInput, ProgramOutline, Week, WeekInput } from "../domain/program";

// ContentRepository over the content tables. Use the request's server client (publishable key):
// RLS decides who writes (only coach and admin), so a student's write fails as forbidden or
// touches no row (not_found).

type ProgramRow = {
  id: string;
  slug: string;
  title: string;
  kind: Program["kind"];
  duration_weeks: number;
  is_published: boolean;
};
type WeekRow = { id: string; block_id: string; position: number; focus_md: string | null };
type BlockRow = {
  id: string;
  program_id: string;
  position: number;
  title: string;
  quote: string | null;
  goal_md: string | null;
  guidelines_md: string | null;
  rpe_min: number | null;
  rpe_max: number | null;
  rir_target: number | null;
  progression_rule: Block["progressionRule"];
  weeks?: WeekRow[];
};

const PROGRAM_COLUMNS = "id, slug, title, kind, duration_weeks, is_published";
const BLOCK_COLUMNS =
  "id, program_id, position, title, quote, goal_md, guidelines_md, rpe_min, rpe_max, rir_target, progression_rule";
const WEEK_COLUMNS = "id, block_id, position, focus_md";

export function toProgram(row: ProgramRow): Program {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    kind: row.kind,
    durationWeeks: row.duration_weeks,
    isPublished: row.is_published,
  };
}

function toWeek(row: WeekRow): Week {
  return { id: row.id, blockId: row.block_id, position: row.position, focusMd: row.focus_md };
}

function toBlock(row: BlockRow): Block {
  return {
    id: row.id,
    programId: row.program_id,
    position: row.position,
    title: row.title,
    quote: row.quote,
    goalMd: row.goal_md,
    guidelinesMd: row.guidelines_md,
    // numeric columns may arrive as strings depending on the PostgREST settings.
    rpeMin: row.rpe_min === null ? null : Number(row.rpe_min),
    rpeMax: row.rpe_max === null ? null : Number(row.rpe_max),
    rirTarget: row.rir_target,
    progressionRule: row.progression_rule,
  };
}

// Blocks and weeks sorted by position, whatever order the embed returns.
export function toProgramOutline(row: ProgramRow & { blocks: BlockRow[] }): ProgramOutline {
  const byPosition = <T extends { position: number }>(a: T, b: T) => a.position - b.position;
  return {
    ...toProgram(row),
    blocks: [...row.blocks].sort(byPosition).map((block) => ({
      ...toBlock(block),
      weeks: [...(block.weeks ?? [])].sort(byPosition).map(toWeek),
    })),
  };
}

// Postgres and PostgREST errors to the outcomes the use cases understand.
export function toFailure(error: PostgrestError): Exclude<WriteOutcome, { status: "ok" }> {
  switch (error.code) {
    case "23505":
      return { status: "conflict" };
    case "23503":
      return { status: "in_use" };
    case "42501":
      return { status: "forbidden" };
    case "PGRST116":
      return { status: "not_found" };
    default:
      console.error("Content storage failed", error);
      return { status: "unavailable" };
  }
}

function programRow(input: ProgramInput) {
  return {
    slug: input.slug,
    title: input.title,
    kind: input.kind,
    duration_weeks: input.durationWeeks,
    is_published: input.isPublished,
  };
}

function blockRow(input: BlockInput) {
  return {
    position: input.position,
    title: input.title,
    quote: input.quote,
    goal_md: input.goalMd,
    guidelines_md: input.guidelinesMd,
    rpe_min: input.rpeMin,
    rpe_max: input.rpeMax,
    rir_target: input.rirTarget,
    progression_rule: input.progressionRule,
  };
}

function weekRow(input: WeekInput) {
  return { position: input.position, focus_md: input.focusMd };
}

type Table = "programs" | "blocks" | "weeks";

export function createSupabaseContentRepository(supabase: SupabaseClient): ContentRepository {
  // Insert without id (with the parent), update with id (never the parent, so a row cannot move to
  // another program or block). RLS-hidden or missing rows come back as not_found, and so does a
  // parent deleted meanwhile (foreign key violation on insert).
  async function save(
    table: Table,
    row: Record<string, unknown>,
    parent: Record<string, string>,
    id?: string,
  ): Promise<WriteOutcome<string>> {
    const query = id
      ? supabase.from(table).update(row).eq("id", id).select("id").maybeSingle()
      : supabase.from(table).insert({ ...row, ...parent }).select("id").single();
    const { data, error } = await query;
    if (error?.code === "23503") return { status: "not_found" };
    if (error) return toFailure(error);
    return data ? { status: "ok", value: data.id as string } : { status: "not_found" };
  }

  async function remove(table: Table, id: string): Promise<WriteOutcome> {
    const { data, error } = await supabase.from(table).delete().eq("id", id).select("id");
    if (error) return toFailure(error);
    return (data ?? []).length > 0 ? { status: "ok", value: undefined } : { status: "not_found" };
  }

  return {
    async listPrograms() {
      const { data, error } = await supabase.from("programs").select(PROGRAM_COLUMNS).order("title");
      if (error) throw new Error(`Could not list programs: ${error.message}`, { cause: error });
      return (data as ProgramRow[]).map(toProgram);
    },

    async getProgramOutline(programId) {
      const { data, error } = await supabase
        .from("programs")
        .select(`${PROGRAM_COLUMNS}, blocks(${BLOCK_COLUMNS}, weeks(${WEEK_COLUMNS}))`)
        .eq("id", programId)
        .maybeSingle();
      if (error) throw new Error(`Could not read the program: ${error.message}`, { cause: error });
      return data ? toProgramOutline(data as ProgramRow & { blocks: BlockRow[] }) : null;
    },

    saveProgram: (input, id) => save("programs", programRow(input), {}, id),
    saveBlock: (programId, input, id) => save("blocks", blockRow(input), { program_id: programId }, id),
    saveWeek: (blockId, input, id) => save("weeks", weekRow(input), { block_id: blockId }, id),
    deleteProgram: (id) => remove("programs", id),
    deleteBlock: (id) => remove("blocks", id),
    deleteWeek: (id) => remove("weeks", id),

    async setBlockOrder(programId, orderedBlockIds) {
      const { error } = await supabase.rpc("set_block_order", { program: programId, ordered: orderedBlockIds });
      // 22023: the order no longer names every block of the program exactly once.
      if (error?.code === "22023") return { status: "stale" };
      return error ? toFailure(error) : { status: "ok", value: undefined };
    },
  };
}
