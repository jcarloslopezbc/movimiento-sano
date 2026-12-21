import "server-only";

import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";

import type { ContentRepository, WriteOutcome } from "../application/ports";
import type { AccessMode, Block, BlockInput, Program, ProgramInput, ProgramOutline, Week, WeekInput } from "../domain/program";
import { type DayExercise, type DayExerciseInput, SET_UNITS, type SetGroup } from "../domain/day-exercise";
import type { Exercise, ExerciseInput } from "../domain/exercise";
import type { LibraryCategory, LibraryCategoryInput, LibraryItem, LibraryItemInput } from "../domain/library";
import type { BlockMappingInput, DayInput, TemplateInput, WorkoutTemplate } from "../domain/routine";
import type { Offer, OfferInput } from "../domain/sale";
import type { LinkedVideo } from "../domain/video";

// ContentRepository over the content tables. Use the request's server client (publishable key):
// RLS decides who writes (only coach and admin), so a student's write fails as forbidden or
// touches no row (not_found).

type ProgramRow = {
  id: string;
  slug: string;
  title: string;
  duration_weeks: number;
  is_published: boolean;
  months_per_period: number;
  weeks_per_block: number;
  description_md: string | null;
  access_from: string | null;
  access_mode: AccessMode;
};
type WeekRow = { id: string; block_id: string; position: number; focus_md: string | null; is_published: boolean };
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
  fatigue_gate: number | null;
  progression_rule: Block["progressionRule"];
  weeks?: WeekRow[];
};

const PROGRAM_COLUMNS = "id, slug, title, duration_weeks, is_published, months_per_period, weeks_per_block, description_md, access_from, access_mode";
const BLOCK_COLUMNS =
  "id, program_id, position, title, quote, goal_md, guidelines_md, rpe_min, rpe_max, rir_target, fatigue_gate, progression_rule";
const WEEK_COLUMNS = "id, block_id, position, focus_md, is_published";

export function toProgram(row: ProgramRow): Program {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    durationWeeks: row.duration_weeks,
    isPublished: row.is_published,
    monthsPerPeriod: row.months_per_period,
    weeksPerBlock: row.weeks_per_block,
    description: row.description_md,
    accessFrom: row.access_from,
    accessMode: row.access_mode,
  };
}

function toWeek(row: WeekRow): Week {
  return { id: row.id, blockId: row.block_id, position: row.position, focusMd: row.focus_md, isPublished: row.is_published };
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
    fatigueGate: row.fatigue_gate,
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
    duration_weeks: input.durationWeeks,
    is_published: input.isPublished,
    months_per_period: input.monthsPerPeriod,
    weeks_per_block: input.weeksPerBlock,
    // Omitted when the form did not send it, so the column keeps its value.
    ...(input.description === undefined ? {} : { description_md: input.description }),
    ...(input.accessFrom === undefined ? {} : { access_from: input.accessFrom }),
    ...(input.accessMode === undefined ? {} : { access_mode: input.accessMode }),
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
    fatigue_gate: input.fatigueGate,
    progression_rule: input.progressionRule,
  };
}

function weekRow(input: WeekInput) {
  // `isPublished` is omitted when the form did not send it, so the column keeps its value.
  return { position: input.position, focus_md: input.focusMd, ...(input.isPublished === undefined ? {} : { is_published: input.isPublished }) };
}

type VideoRow = { id: string; title: string; duration_seconds: number | null };

function toLinkedVideo(row: VideoRow | null | undefined): LinkedVideo | null {
  return row ? { id: row.id, title: row.title, durationSeconds: row.duration_seconds } : null;
}

type DayRow = {
  id: string;
  workout_template_id: string;
  week_from: number;
  week_to: number;
  day_index: number;
  title: string;
  video_id: string | null;
  video?: VideoRow | null;
};
type MappingRow = { id: string; block_id: string; workout_template_id: string; week_offset: number };
type TemplateRow = {
  id: string;
  program_id: string;
  environment: WorkoutTemplate["environment"];
  level: WorkoutTemplate["level"];
  title: string;
  cover_weeks: number;
  progression_md: string | null;
  is_published: boolean;
  workout_days: DayRow[];
  block_templates: MappingRow[];
};

const TEMPLATE_SELECT =
  "id, program_id, environment, level, title, cover_weeks, progression_md, is_published, " +
  "workout_days(id, workout_template_id, week_from, week_to, day_index, title, video_id, video:videos(id, title, duration_seconds)), " +
  "block_templates(id, block_id, workout_template_id, week_offset)";

// Days sorted by first week then weekday, mapped blocks by their routine weeks.
export function toTemplate(row: TemplateRow): WorkoutTemplate {
  return {
    id: row.id,
    programId: row.program_id,
    environment: row.environment,
    level: row.level,
    title: row.title,
    coverWeeks: row.cover_weeks,
    progressionMd: row.progression_md,
    isPublished: row.is_published,
    days: [...row.workout_days]
      .sort((a, b) => a.week_from - b.week_from || a.day_index - b.day_index)
      .map((day) => ({
        id: day.id,
        templateId: day.workout_template_id,
        weekFrom: day.week_from,
        weekTo: day.week_to,
        dayIndex: day.day_index,
        title: day.title,
        videoId: day.video_id,
        video: toLinkedVideo(day.video),
      })),
    blocks: [...row.block_templates]
      .sort((a, b) => a.week_offset - b.week_offset)
      .map((mapping) => ({
        id: mapping.id,
        templateId: mapping.workout_template_id,
        blockId: mapping.block_id,
        weekOffset: mapping.week_offset,
      })),
  };
}

function templateRow(input: TemplateInput) {
  return {
    environment: input.environment,
    level: input.level,
    title: input.title,
    cover_weeks: input.coverWeeks,
    progression_md: input.progressionMd,
    ...(input.isPublished === undefined ? {} : { is_published: input.isPublished }),
  };
}

function dayRow(input: DayInput) {
  return { week_from: input.weekFrom, week_to: input.weekTo, day_index: input.dayIndex, title: input.title };
}

function mappingRow(input: BlockMappingInput) {
  return { block_id: input.blockId, week_offset: input.weekOffset };
}

type ExerciseRow = {
  id: string;
  name: string;
  demo_video_id: string | null;
  demo_video?: VideoRow | null;
  cues_md: string | null;
  muscle_groups: string[];
  equipment: string[];
  library_categories?: Array<{ category_id: string }> | null;
};

const EXERCISE_COLUMNS =
  "id, name, demo_video_id, cues_md, muscle_groups, equipment, demo_video:videos(id, title, duration_seconds), library_categories:exercise_library_categories(category_id)";

export function toExercise(row: ExerciseRow): Exercise {
  return {
    id: row.id,
    name: row.name,
    demoVideoId: row.demo_video_id,
    demoVideo: toLinkedVideo(row.demo_video),
    cuesMd: row.cues_md,
    muscleGroups: row.muscle_groups,
    equipment: row.equipment,
    libraryCategoryIds: (row.library_categories ?? []).map((link) => link.category_id),
  };
}

// The demo video is not written here: the Bunny picker (T4) sets it.
function exerciseRow(input: ExerciseInput) {
  return { name: input.name, cues_md: input.cuesMd, muscle_groups: input.muscleGroups, equipment: input.equipment };
}

type LibraryCategoryRow = { id: string; name: string; position: number };

function toLibraryCategory(row: LibraryCategoryRow): LibraryCategory {
  return { id: row.id, name: row.name, position: row.position };
}

type LibraryItemRow = {
  id: string;
  level: LibraryItem["level"];
  body_zones: string[];
  conditions: string[];
  when_to_use_md: string | null;
  video: VideoRow;
  categories: Array<{ category_id: string; position: number }>;
};

const LIBRARY_COLUMNS =
  "id, level, body_zones, conditions, when_to_use_md, video:videos(id, title, duration_seconds), categories:library_item_categories(category_id, position)";

function toLibraryItem(row: LibraryItemRow): LibraryItem {
  return {
    id: row.id,
    level: row.level,
    bodyZones: row.body_zones,
    conditions: row.conditions,
    whenToUseMd: row.when_to_use_md,
    video: toLinkedVideo(row.video)!,
    categories: row.categories
      .map((link) => ({ categoryId: link.category_id, position: link.position }))
      .sort((a, b) => a.position - b.position || a.categoryId.localeCompare(b.categoryId)),
  };
}

// Keeps the order the query returned (oldest first); the order inside a category is each link's
// position.
export function toLibraryItems(rows: LibraryItemRow[]): LibraryItem[] {
  return rows.map(toLibraryItem);
}

// Neither the video (the picker sets it) nor the categories (their links are written apart).
function libraryItemRow(input: LibraryItemInput) {
  return {
    level: input.level,
    body_zones: input.bodyZones,
    conditions: input.conditions,
    when_to_use_md: input.whenToUseMd,
  };
}

type OfferRow = {
  id: string;
  program_id: string;
  title: string;
  periods: number | null;
  price_mxn: number | string;
  access_months: number;
  is_active: boolean;
  promo_price_mxn?: number | string | null;
  promo_until?: string | null;
};

const OFFER_COLUMNS = "id, program_id, title, periods, price_mxn, access_months, is_active, promo_price_mxn, promo_until";

export function toOffer(row: OfferRow): Offer {
  return {
    id: row.id,
    programId: row.program_id,
    title: row.title,
    periods: row.periods,
    // numeric columns may arrive as strings depending on the PostgREST settings.
    priceMxn: Number(row.price_mxn),
    accessMonths: row.access_months,
    isActive: row.is_active,
    promoPriceMxn: row.promo_price_mxn == null ? null : Number(row.promo_price_mxn),
    promoUntil: row.promo_until ?? null,
  };
}

function offerRow(input: OfferInput) {
  // The launch price and its last day are a pair: a form that sends neither leaves them as they are.
  const promo = input.promoPriceMxn === undefined && input.promoUntil === undefined;
  return {
    title: input.title,
    periods: input.periods,
    price_mxn: input.priceMxn,
    access_months: input.accessMonths,
    is_active: input.isActive,
    ...(promo ? {} : { promo_price_mxn: input.promoPriceMxn ?? null, promo_until: input.promoUntil ?? null }),
  };
}

// Stored set group: exactly one target key (`reps`, `seconds` or `minutes`), an optional range end
// (`<target>_max`), `count` and an optional `load_hint`; `reps` may be "max" (spec §4.1).
type SetGroupRow = Record<string, unknown>;
export type DayExerciseRow = {
  id: string;
  workout_day_id: string;
  position: number;
  exercise_id: string;
  alternative_exercise_id: string | null;
  superset_group: string | null;
  sets_scheme: SetGroupRow[];
  rest_seconds: number | null;
  rest_seconds_max: number | null;
  tempo: string | null;
  intensity_type: DayExercise["intensityType"];
  intensity_value: number | string | null;
  intensity_value_max: number | string | null;
  second_intensity_type: DayExercise["secondIntensityType"];
  second_intensity_value: number | string | null;
  second_intensity_value_max: number | string | null;
  per_side: DayExercise["perSide"];
  goal_tag: DayExercise["goalTag"];
  requires_review: boolean;
  notes_md: string | null;
  exercise: { name: string } | null;
  alternative: { name: string } | null;
};

export const DAY_EXERCISE_COLUMNS =
  "id, workout_day_id, position, exercise_id, alternative_exercise_id, superset_group, sets_scheme, rest_seconds, rest_seconds_max, " +
  "tempo, intensity_type, intensity_value, intensity_value_max, second_intensity_type, second_intensity_value, second_intensity_value_max, per_side, goal_tag, requires_review, notes_md, " +
  "exercise:exercises!day_exercises_exercise_id_fkey(name), alternative:exercises!day_exercises_alternative_exercise_id_fkey(name)";

const isPositiveInteger = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;

function toSetGroup(stored: unknown): SetGroup | null {
  if (typeof stored !== "object" || stored === null) return null;
  const row = stored as SetGroupRow;
  const units = SET_UNITS.filter((key) => row[key] !== undefined);
  const [unit] = units;
  if (unit === undefined || units.length !== 1 || !isPositiveInteger(row.count)) return null;
  if (row.load_hint !== undefined && typeof row.load_hint !== "string") return null;
  const amount = row[unit];
  const amountMax = row[`${unit}_max`];
  const group: SetGroup = { count: row.count, unit, amount: "max" };
  if (amount === "max") {
    if (unit !== "reps" || amountMax !== undefined) return null;
  } else {
    if (!isPositiveInteger(amount)) return null;
    group.amount = amount;
    if (amountMax !== undefined) {
      if (!isPositiveInteger(amountMax) || amountMax <= amount) return null;
      group.amountMax = amountMax;
    }
  }
  if (row.load_hint) group.loadHint = row.load_hint as string;
  return group;
}

function toSetGroupRow(group: SetGroup): SetGroupRow {
  return {
    [group.unit]: group.amount,
    ...(group.amountMax === undefined ? {} : { [`${group.unit}_max`]: group.amountMax }),
    count: group.count,
    ...(group.loadHint ? { load_hint: group.loadHint } : {}),
  };
}

// The CMS writes only readable groups, but `sets_scheme` is free jsonb: a row written another way
// (seed, SQL) shows the groups it can read instead of failing the whole day.
function toSetsScheme(row: DayExerciseRow): SetGroup[] {
  const stored: unknown = row.sets_scheme;
  const groups = Array.isArray(stored) ? stored.map(toSetGroup) : [];
  const readable = groups.filter((group): group is SetGroup => group !== null);
  if (!Array.isArray(stored) || readable.length !== groups.length) {
    console.error("Day exercise has an unreadable sets_scheme", { id: row.id });
  }
  return readable;
}

// numeric columns may arrive as strings depending on the PostgREST settings.
const toNumber = (value: number | string | null) => (value === null ? null : Number(value));

// By position, whatever order the query returned.
export function toDayExercises(rows: DayExerciseRow[]): DayExercise[] {
  return rows
    .map((row) => ({
      id: row.id,
      dayId: row.workout_day_id,
      position: row.position,
      exerciseId: row.exercise_id,
      exerciseName: row.exercise?.name ?? "",
      alternativeExerciseId: row.alternative_exercise_id,
      alternativeExerciseName: row.alternative?.name ?? null,
      setsScheme: toSetsScheme(row),
      restSeconds: row.rest_seconds,
      restSecondsMax: row.rest_seconds_max,
      tempo: row.tempo,
      intensityType: row.intensity_type,
      intensityValue: toNumber(row.intensity_value),
      intensityValueMax: toNumber(row.intensity_value_max),
      secondIntensityType: row.second_intensity_type,
      secondIntensityValue: toNumber(row.second_intensity_value),
      secondIntensityValueMax: toNumber(row.second_intensity_value_max),
      perSide: row.per_side,
      goalTag: row.goal_tag,
      supersetGroup: row.superset_group,
      requiresReview: row.requires_review,
      notesMd: row.notes_md,
    }))
    .sort((a, b) => a.position - b.position);
}

// Never the position (storage and set_day_exercise_order decide it).
function dayExerciseRow(input: DayExerciseInput) {
  return {
    exercise_id: input.exerciseId,
    alternative_exercise_id: input.alternativeExerciseId,
    sets_scheme: input.setsScheme.map(toSetGroupRow),
    rest_seconds: input.restSeconds,
    rest_seconds_max: input.restSecondsMax,
    tempo: input.tempo,
    intensity_type: input.intensityType,
    intensity_value: input.intensityValue,
    intensity_value_max: input.intensityValueMax,
    second_intensity_type: input.secondIntensityType,
    second_intensity_value: input.secondIntensityValue,
    second_intensity_value_max: input.secondIntensityValueMax,
    per_side: input.perSide,
    goal_tag: input.goalTag,
    superset_group: input.supersetGroup,
    requires_review: input.requiresReview,
    notes_md: input.notesMd,
  };
}

type Table =
  | "programs"
  | "blocks"
  | "weeks"
  | "workout_templates"
  | "workout_days"
  | "block_templates"
  | "exercises"
  | "library_items"
  | "library_categories"
  | "day_exercises"
  | "program_offers";

export function createSupabaseContentRepository(supabase: SupabaseClient): ContentRepository {
  // Insert without id (with the parent); update by id under that same parent, never writing the
  // parent, so a row can neither move nor be edited through another parent's page. RLS-hidden,
  // missing or foreign rows come back as not_found, and so does a parent deleted meanwhile
  // (foreign key violation on insert).
  async function save(
    table: Table,
    row: Record<string, unknown>,
    parent: Record<string, string>,
    id?: string,
  ): Promise<WriteOutcome<string>> {
    let query;
    if (id) {
      let update = supabase.from(table).update(row).eq("id", id);
      for (const [column, value] of Object.entries(parent)) update = update.eq(column, value);
      query = update.select("id").maybeSingle();
    } else {
      query = supabase.from(table).insert({ ...row, ...parent }).select("id").single();
    }
    const { data, error } = await query;
    if (error?.code === "23503") return { status: "not_found" };
    // Routine triggers (migration 20261130190000): RT001 the block belongs to another program
    // than the routine; RT002 a day or mapped block falls outside the routine's weeks.
    if (error?.code === "RT001") return { status: "not_found" };
    if (error?.code === "RT002") return { status: "outside_routine" };
    if (error) return toFailure(error);
    return data ? { status: "ok", value: data.id as string } : { status: "not_found" };
  }

  async function remove(table: Table, id: string): Promise<WriteOutcome> {
    const { data, error } = await supabase.from(table).delete().eq("id", id).select("id");
    if (error) return toFailure(error);
    return (data ?? []).length > 0 ? { status: "ok", value: undefined } : { status: "not_found" };
  }

  // Replaces the category links of a library item or an exercise: the new ones are inserted first
  // (storage puts them last in their category; the ones already there are left alone), then the
  // links to categories no longer listed are deleted. A category deleted meanwhile is not_found.
  async function replaceCategoryLinks(
    table: "library_item_categories" | "exercise_library_categories",
    ownerColumn: "library_item_id" | "exercise_id",
    ownerId: string,
    categoryIds: string[],
  ): Promise<WriteOutcome> {
    if (categoryIds.length > 0) {
      const rows = categoryIds.map((categoryId) => ({ [ownerColumn]: ownerId, category_id: categoryId }));
      const { error } = await supabase.from(table).upsert(rows, { onConflict: `${ownerColumn},category_id`, ignoreDuplicates: true });
      if (error?.code === "23503") return { status: "not_found" };
      if (error) return toFailure(error);
    }
    let removal = supabase.from(table).delete().eq(ownerColumn, ownerId);
    if (categoryIds.length > 0) removal = removal.not("category_id", "in", `(${categoryIds.join(",")})`);
    const { error } = await removal;
    return error ? toFailure(error) : { status: "ok", value: undefined };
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

    async getWeeksPerBlockOfBlock(blockId) {
      const { data, error } = await supabase.from("blocks").select("program:programs(weeks_per_block)").eq("id", blockId).maybeSingle();
      if (error) throw new Error(`Could not read the block: ${error.message}`, { cause: error });
      const program = data?.program as { weeks_per_block: number } | { weeks_per_block: number }[] | null | undefined;
      const row = Array.isArray(program) ? program[0] : program;
      return row ? row.weeks_per_block : null;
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

    async listTemplates(programId) {
      const { data, error } = await supabase
        .from("workout_templates")
        .select(TEMPLATE_SELECT)
        .eq("program_id", programId)
        .order("title");
      if (error) throw new Error(`Could not list routines: ${error.message}`, { cause: error });
      return (data as unknown as TemplateRow[]).map(toTemplate);
    },

    async getTemplate(templateId) {
      const { data, error } = await supabase.from("workout_templates").select(TEMPLATE_SELECT).eq("id", templateId).maybeSingle();
      if (error) throw new Error(`Could not read the routine: ${error.message}`, { cause: error });
      return data ? toTemplate(data as unknown as TemplateRow) : null;
    },

    saveTemplate: (programId, input, id) => save("workout_templates", templateRow(input), { program_id: programId }, id),
    saveDay: (templateId, input, id) => save("workout_days", dayRow(input), { workout_template_id: templateId }, id),
    saveBlockMapping: (templateId, input, id) =>
      save("block_templates", mappingRow(input), { workout_template_id: templateId }, id),
    deleteTemplate: (id) => remove("workout_templates", id),
    deleteDay: (id) => remove("workout_days", id),
    deleteBlockMapping: (id) => remove("block_templates", id),

    async listExercises() {
      const { data, error } = await supabase.from("exercises").select(EXERCISE_COLUMNS).order("name");
      if (error) throw new Error(`Could not list exercises: ${error.message}`, { cause: error });
      return (data as unknown as ExerciseRow[]).map(toExercise);
    },

    async getExercise(id) {
      const { data, error } = await supabase.from("exercises").select(EXERCISE_COLUMNS).eq("id", id).maybeSingle();
      if (error) throw new Error(`Could not read the exercise: ${error.message}`, { cause: error });
      return data ? toExercise(data as unknown as ExerciseRow) : null;
    },

    saveExercise: (input, id) => save("exercises", exerciseRow(input), {}, id),
    deleteExercise: (id) => remove("exercises", id),
    setExerciseLibraryCategories: (exerciseId, categoryIds) =>
      replaceCategoryLinks("exercise_library_categories", "exercise_id", exerciseId, categoryIds),

    async registerVideo(video) {
      const { data, error } = await supabase
        .from("videos")
        .upsert(
          {
            provider: "bunny",
            provider_id: video.providerId,
            library_id: video.libraryId,
            title: video.title,
            duration_seconds: video.durationSeconds,
            thumbnail_file_name: video.thumbnailFileName,
          },
          { onConflict: "provider,provider_id" },
        )
        .select("id")
        .single();
      if (error) return toFailure(error);
      return { status: "ok", value: data.id as string };
    },

    // A video deleted meanwhile fails the foreign key: not_found, like a deleted day.
    setDayVideo: (templateId, dayId, videoId) =>
      save("workout_days", { video_id: videoId }, { workout_template_id: templateId }, dayId),
    setExerciseVideo: (exerciseId, videoId) => save("exercises", { demo_video_id: videoId }, {}, exerciseId),
    setProgramWelcomeVideo: (programId, videoId) => save("programs", { welcome_video_id: videoId }, {}, programId),

    async listLibraryCategories() {
      const { data, error } = await supabase.from("library_categories").select("id, name, position").order("position");
      if (error) throw new Error(`Could not list the library categories: ${error.message}`, { cause: error });
      return (data as unknown as LibraryCategoryRow[]).map(toLibraryCategory);
    },

    saveLibraryCategory: (input: LibraryCategoryInput, id) => save("library_categories", { name: input.name }, {}, id),
    // 23503 (a video or an exercise still shows in it) is in_use.
    deleteLibraryCategory: (id) => remove("library_categories", id),

    async setLibraryCategoryOrder(orderedCategoryIds) {
      const { error } = await supabase.rpc("set_library_category_order", { ordered: orderedCategoryIds });
      // 22023: the order no longer names every category exactly once.
      if (error?.code === "22023") return { status: "stale" };
      return error ? toFailure(error) : { status: "ok", value: undefined };
    },

    async listLibraryItems() {
      const { data, error } = await supabase.from("library_items").select(LIBRARY_COLUMNS).order("created_at").order("id");
      if (error) throw new Error(`Could not list the library: ${error.message}`, { cause: error });
      return toLibraryItems(data as unknown as LibraryItemRow[]);
    },

    async getLibraryItem(id) {
      const { data, error } = await supabase.from("library_items").select(LIBRARY_COLUMNS).eq("id", id).maybeSingle();
      if (error) throw new Error(`Could not read the library item: ${error.message}`, { cause: error });
      return data ? toLibraryItem(data as unknown as LibraryItemRow) : null;
    },

    // A video deleted meanwhile fails the foreign key: not_found. If the links cannot be written
    // the item is removed again, so no item is left without a category.
    async createLibraryItem(input, videoId) {
      const created = await save("library_items", { ...libraryItemRow(input), video_id: videoId }, {});
      if (created.status !== "ok") return created;
      const linked = await replaceCategoryLinks("library_item_categories", "library_item_id", created.value, input.categoryIds);
      if (linked.status === "ok") return created;
      await supabase.from("library_items").delete().eq("id", created.value);
      return linked;
    },

    async updateLibraryItem(id, input) {
      const updated = await save("library_items", libraryItemRow(input), {}, id);
      if (updated.status !== "ok") return updated;
      const linked = await replaceCategoryLinks("library_item_categories", "library_item_id", id, input.categoryIds);
      return linked.status === "ok" ? updated : linked;
    },

    deleteLibraryItem: (id) => remove("library_items", id),
    setLibraryItemVideo: (id, videoId) => save("library_items", { video_id: videoId }, {}, id),
    setLibraryItemCategories: (itemId, categoryIds) =>
      replaceCategoryLinks("library_item_categories", "library_item_id", itemId, categoryIds),

    async setLibraryOrder(categoryId, orderedItemIds) {
      const { error } = await supabase.rpc("set_library_order", { category: categoryId, ordered: orderedItemIds });
      // 22023: the order no longer names every item of the category exactly once.
      if (error?.code === "22023") return { status: "stale" };
      return error ? toFailure(error) : { status: "ok", value: undefined };
    },

    async listLibraryExercises() {
      const { data, error } = await supabase
        .from("exercise_library_categories")
        .select("exercise_id, category_id, position")
        .order("category_id")
        .order("position");
      if (error) throw new Error(`Could not list the library exercises: ${error.message}`, { cause: error });
      return (data as unknown as Array<{ exercise_id: string; category_id: string; position: number }>).map((row) => ({
        exerciseId: row.exercise_id,
        categoryId: row.category_id,
        position: row.position,
      }));
    },

    async setLibraryExerciseOrder(categoryId, orderedExerciseIds) {
      const { error } = await supabase.rpc("set_library_exercise_order", { category: categoryId, ordered: orderedExerciseIds });
      // 22023: the order no longer names every exercise of the category exactly once.
      if (error?.code === "22023") return { status: "stale" };
      return error ? toFailure(error) : { status: "ok", value: undefined };
    },

    async listOffers(programId) {
      const { data, error } = await supabase.from("program_offers").select(OFFER_COLUMNS).eq("program_id", programId).order("periods", { nullsFirst: false });
      if (error) throw new Error(`Could not list offers: ${error.message}`, { cause: error });
      return (data as unknown as OfferRow[]).map(toOffer);
    },

    saveOffer: (programId, input, id) => save("program_offers", offerRow(input), { program_id: programId }, id),

    async deleteOffer(programId, id) {
      const { data, error } = await supabase.from("program_offers").delete().eq("id", id).eq("program_id", programId).select("id");
      if (error) return toFailure(error);
      return (data ?? []).length > 0 ? { status: "ok", value: undefined } : { status: "not_found" };
    },

    async listDayExercises(dayId) {
      const { data, error } = await supabase.from("day_exercises").select(DAY_EXERCISE_COLUMNS).eq("workout_day_id", dayId).order("position");
      if (error) throw new Error(`Could not list the day's exercises: ${error.message}`, { cause: error });
      return toDayExercises(data as unknown as DayExerciseRow[]);
    },

    // A day or a catalog exercise deleted meanwhile fails the foreign key: not_found.
    saveDayExercise: (dayId, input, id) => save("day_exercises", dayExerciseRow(input), { workout_day_id: dayId }, id),

    async deleteDayExercise(dayId, id) {
      const { data, error } = await supabase.from("day_exercises").delete().eq("id", id).eq("workout_day_id", dayId).select("id");
      if (error) return toFailure(error);
      return (data ?? []).length > 0 ? { status: "ok", value: undefined } : { status: "not_found" };
    },

    async setDayExerciseOrder(dayId, orderedIds) {
      const { error } = await supabase.rpc("set_day_exercise_order", { day: dayId, ordered: orderedIds });
      // 22023: the order no longer names every exercise of the day exactly once.
      if (error?.code === "22023") return { status: "stale" };
      return error ? toFailure(error) : { status: "ok", value: undefined };
    },
  };
}
