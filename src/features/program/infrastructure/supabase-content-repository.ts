import "server-only";

import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";

import type { ContentRepository, WriteOutcome } from "../application/ports";
import type { Block, BlockInput, Program, ProgramInput, ProgramOutline, Week, WeekInput } from "../domain/program";
import { type DayExercise, type DayExerciseInput, SET_UNITS, type SetGroup } from "../domain/day-exercise";
import type { Exercise, ExerciseInput } from "../domain/exercise";
import { LIBRARY_CATEGORIES, type LibraryItem, type LibraryItemInput } from "../domain/library";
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
  kind: Program["kind"];
  duration_weeks: number;
  is_published: boolean;
  months_per_period: number;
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
  fatigue_gate: number | null;
  progression_rule: Block["progressionRule"];
  weeks?: WeekRow[];
};

const PROGRAM_COLUMNS = "id, slug, title, kind, duration_weeks, is_published, months_per_period";
const BLOCK_COLUMNS =
  "id, program_id, position, title, quote, goal_md, guidelines_md, rpe_min, rpe_max, rir_target, fatigue_gate, progression_rule";
const WEEK_COLUMNS = "id, block_id, position, focus_md";

export function toProgram(row: ProgramRow): Program {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    kind: row.kind,
    durationWeeks: row.duration_weeks,
    isPublished: row.is_published,
    monthsPerPeriod: row.months_per_period,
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
    kind: input.kind,
    duration_weeks: input.durationWeeks,
    is_published: input.isPublished,
    months_per_period: input.monthsPerPeriod,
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
  return { position: input.position, focus_md: input.focusMd };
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
  workout_days: DayRow[];
  block_templates: MappingRow[];
};

const TEMPLATE_SELECT =
  "id, program_id, environment, level, title, cover_weeks, progression_md, " +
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
};

const EXERCISE_COLUMNS =
  "id, name, demo_video_id, cues_md, muscle_groups, equipment, demo_video:videos(id, title, duration_seconds)";

export function toExercise(row: ExerciseRow): Exercise {
  return {
    id: row.id,
    name: row.name,
    demoVideoId: row.demo_video_id,
    demoVideo: toLinkedVideo(row.demo_video),
    cuesMd: row.cues_md,
    muscleGroups: row.muscle_groups,
    equipment: row.equipment,
  };
}

// The demo video is not written here: the Bunny picker (T4) sets it.
function exerciseRow(input: ExerciseInput) {
  return { name: input.name, cues_md: input.cuesMd, muscle_groups: input.muscleGroups, equipment: input.equipment };
}

type LibraryItemRow = {
  id: string;
  category: LibraryItem["category"];
  position: number;
  level: LibraryItem["level"];
  body_zones: string[];
  conditions: string[];
  when_to_use_md: string | null;
  video: VideoRow;
};

const LIBRARY_COLUMNS =
  "id, category, position, level, body_zones, conditions, when_to_use_md, video:videos(id, title, duration_seconds)";

function toLibraryItem(row: LibraryItemRow): LibraryItem {
  return {
    id: row.id,
    category: row.category,
    position: row.position,
    level: row.level,
    bodyZones: row.body_zones,
    conditions: row.conditions,
    whenToUseMd: row.when_to_use_md,
    video: toLinkedVideo(row.video)!,
  };
}

// By category (in the order of LIBRARY_CATEGORIES) and then position; equal positions keep the
// order the query returned (oldest first).
export function toLibraryItems(rows: LibraryItemRow[]): LibraryItem[] {
  const rank = (item: LibraryItem) => LIBRARY_CATEGORIES.indexOf(item.category);
  return rows.map(toLibraryItem).sort((a, b) => rank(a) - rank(b) || a.position - b.position);
}

// Neither the video (the picker sets it) nor the position (storage and set_library_order do).
function libraryItemRow(input: LibraryItemInput) {
  return {
    category: input.category,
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
};

const OFFER_COLUMNS = "id, program_id, title, periods, price_mxn, access_months, is_active";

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
  };
}

function offerRow(input: OfferInput) {
  return {
    title: input.title,
    periods: input.periods,
    price_mxn: input.priceMxn,
    access_months: input.accessMonths,
    is_active: input.isActive,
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
  goal_tag: DayExercise["goalTag"];
  requires_review: boolean;
  notes_md: string | null;
  exercise: { name: string } | null;
  alternative: { name: string } | null;
};

export const DAY_EXERCISE_COLUMNS =
  "id, workout_day_id, position, exercise_id, alternative_exercise_id, superset_group, sets_scheme, rest_seconds, rest_seconds_max, " +
  "tempo, intensity_type, intensity_value, intensity_value_max, goal_tag, requires_review, notes_md, " +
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

    async listLibraryItems() {
      const { data, error } = await supabase
        .from("library_items")
        .select(LIBRARY_COLUMNS)
        .order("position")
        .order("created_at")
        .order("id");
      if (error) throw new Error(`Could not list the library: ${error.message}`, { cause: error });
      return toLibraryItems(data as unknown as LibraryItemRow[]);
    },

    async getLibraryItem(id) {
      const { data, error } = await supabase.from("library_items").select(LIBRARY_COLUMNS).eq("id", id).maybeSingle();
      if (error) throw new Error(`Could not read the library item: ${error.message}`, { cause: error });
      return data ? toLibraryItem(data as unknown as LibraryItemRow) : null;
    },

    // A video deleted meanwhile fails the foreign key: not_found.
    createLibraryItem: (input, videoId) => save("library_items", { ...libraryItemRow(input), video_id: videoId }, {}),
    updateLibraryItem: (id, input) => save("library_items", libraryItemRow(input), {}, id),
    deleteLibraryItem: (id) => remove("library_items", id),
    setLibraryItemVideo: (id, videoId) => save("library_items", { video_id: videoId }, {}, id),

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

    async setLibraryOrder(category, orderedItemIds) {
      const { error } = await supabase.rpc("set_library_order", { category, ordered: orderedItemIds });
      // 22023: the order no longer names every item of the category exactly once.
      if (error?.code === "22023") return { status: "stale" };
      return error ? toFailure(error) : { status: "ok", value: undefined };
    },
  };
}
