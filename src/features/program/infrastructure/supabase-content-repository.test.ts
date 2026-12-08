import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import type { LibraryItem, LibraryItemInput } from "../domain/library";

vi.mock("server-only", () => ({}));

const { createSupabaseContentRepository, toDayExercises, toOffer, toExercise, toFailure, toLibraryItems, toProgramOutline, toTemplate } = await import(
  "./supabase-content-repository"
);

const pgError = (code: string) => ({ code, message: "m", details: "", hint: "", name: "PostgrestError" }) as PostgrestError;

describe("toFailure", () => {
  it.each([
    ["23505", "conflict"],
    ["23503", "in_use"],
    ["42501", "forbidden"],
    ["PGRST116", "not_found"],
    ["57014", "unavailable"],
  ])("maps %s to %s", (code, status) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(toFailure(pgError(code))).toEqual({ status });
  });
});

describe("toProgramOutline", () => {
  it("maps columns to the domain and sorts blocks and weeks by position", () => {
    const outline = toProgramOutline({
      id: "p1",
      slug: "guia-anual",
      title: "Guía anual",
      kind: "annual_guide",
      duration_weeks: 48,
      is_published: true,
      months_per_period: 2,
      blocks: [
        {
          id: "b2",
          program_id: "p1",
          position: 2,
          title: "Two",
          quote: null,
          goal_md: null,
          guidelines_md: null,
          rpe_min: "6.5" as unknown as number,
          rpe_max: 7,
          rir_target: 2,
          fatigue_gate: 8,
          progression_rule: "weekly_wave",
          weeks: [
            { id: "w2", block_id: "b2", position: 2, focus_md: null },
            { id: "w1", block_id: "b2", position: 1, focus_md: "Control" },
          ],
        },
        {
          id: "b1",
          program_id: "p1",
          position: 1,
          title: "One",
          quote: "q",
          goal_md: null,
          guidelines_md: null,
          rpe_min: null,
          rpe_max: null,
          rir_target: null,
          fatigue_gate: null,
          progression_rule: "technique_first",
        },
      ],
    });

    expect(outline).toMatchObject({ id: "p1", durationWeeks: 48, isPublished: true, monthsPerPeriod: 2 });
    expect(outline.blocks.map((block) => block.id)).toEqual(["b1", "b2"]);
    expect(outline.blocks[0]).toMatchObject({ programId: "p1", quote: "q", rpeMin: null, weeks: [] });
    expect(outline.blocks[1]).toMatchObject({ rpeMin: 6.5, rpeMax: 7, rirTarget: 2, progressionRule: "weekly_wave" });
    expect(outline.blocks[1]).toMatchObject({ fatigueGate: 8 });
    expect(outline.blocks[0]).toMatchObject({ fatigueGate: null });
    expect(outline.blocks[1]?.weeks).toEqual([
      { id: "w1", blockId: "b2", position: 1, focusMd: "Control" },
      { id: "w2", blockId: "b2", position: 2, focusMd: null },
    ]);
  });
});

// Minimal stand-in for the query builder: records the table, the written row and the rpc call.
function fakeClient(result: { data?: unknown; error?: PostgrestError | null }) {
  const calls: {
    table?: string;
    method?: string;
    row?: unknown;
    options?: unknown;
    rpc?: unknown;
    order?: string[];
    filters: Array<[string, unknown]>;
  } = {
    filters: [],
  };
  const chain = {
    update: (row: unknown) => ((calls.method = "update"), (calls.row = row), chain),
    insert: (row: unknown) => ((calls.method = "insert"), (calls.row = row), chain),
    delete: () => ((calls.method = "delete"), chain),
    upsert: (row: unknown, options: unknown) => ((calls.method = "upsert"), (calls.row = row), (calls.options = options), chain),
    eq: (column: string, value: unknown) => (calls.filters.push([column, value]), chain),
    select: () => chain,
    order: (column: string) => ((calls.order = [...(calls.order ?? []), column]), chain),
    maybeSingle: async () => ({ data: result.data ?? null, error: result.error ?? null }),
    single: async () => ({ data: result.data ?? null, error: result.error ?? null }),
    // Awaiting the chain itself (delete … select) resolves like the builder does.
    then: (resolve: (value: unknown) => void) => resolve({ data: result.data ?? null, error: result.error ?? null }),
  };
  const client = {
    from: (table: string) => ((calls.table = table), chain),
    rpc: async (name: string, args: unknown) => ((calls.rpc = { name, args }), { error: result.error ?? null }),
  };
  return { client: client as unknown as SupabaseClient, calls };
}

const block = {
  position: 1,
  title: "B",
  quote: null,
  goalMd: null,
  guidelinesMd: null,
  rpeMin: null,
  rpeMax: null,
  rirTarget: null,
  fatigueGate: null,
  progressionRule: "deload",
} as const;

describe("createSupabaseContentRepository", () => {
  it("creates a block under its program", async () => {
    const { client, calls } = fakeClient({ data: { id: "b1" } });
    const result = await createSupabaseContentRepository(client).saveBlock("p1", block);
    expect(result).toEqual({ status: "ok", value: "b1" });
    expect(calls).toMatchObject({ table: "blocks", method: "insert", row: { program_id: "p1", position: 1 } });
  });

  it("never moves a block or a week to another parent on update", async () => {
    const blocks = fakeClient({ data: { id: "b1" } });
    await createSupabaseContentRepository(blocks.client).saveBlock("p2", block, "b1");
    expect(blocks.calls.row).not.toHaveProperty("program_id");
    const weeks = fakeClient({ data: { id: "w1" } });
    await createSupabaseContentRepository(weeks.client).saveWeek("b2", { position: 1, focusMd: null }, "w1");
    expect(weeks.calls.row).not.toHaveProperty("block_id");
  });

  it("reports a parent deleted meanwhile as not_found", async () => {
    const { client } = fakeClient({ error: pgError("23503") });
    expect(await createSupabaseContentRepository(client).saveBlock("gone", block)).toEqual({ status: "not_found" });
  });

  it("reads 22023 as a stale order only when reordering", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const order = fakeClient({ error: pgError("22023") });
    expect(await createSupabaseContentRepository(order.client).setBlockOrder("p1", ["b1"])).toEqual({ status: "stale" });
    expect(order.calls.rpc).toEqual({ name: "set_block_order", args: { program: "p1", ordered: ["b1"] } });
    const save = fakeClient({ error: pgError("22023") });
    expect(await createSupabaseContentRepository(save.client).saveBlock("p1", block)).toEqual({ status: "unavailable" });
  });
});

describe("toTemplate", () => {
  it("writes a routine with its progression text", async () => {
    const created = fakeClient({ data: { id: "t1" } });
    const routine = { environment: "gym", level: "basic", title: "Gym", coverWeeks: 8, progressionMd: "Semanas 1-2: técnica." } as const;
    expect(await createSupabaseContentRepository(created.client).saveTemplate("p1", routine)).toEqual({ status: "ok", value: "t1" });
    expect(created.calls).toMatchObject({
      table: "workout_templates",
      method: "insert",
      row: { program_id: "p1", environment: "gym", level: "basic", title: "Gym", cover_weeks: 8, progression_md: "Semanas 1-2: técnica." },
    });
  });

  it("maps a routine with its days by week and weekday, and its blocks by offset", () => {
    const template = toTemplate({
      id: "t1",
      program_id: "p1",
      environment: "gym",
      level: "basic",
      title: "Gym",
      cover_weeks: 8,
      progression_md: "Semanas 1-2: técnica.",
      workout_days: [
        { id: "d2", workout_template_id: "t1", week_from: 5, week_to: 8, day_index: 1, title: "B", video_id: null },
        { id: "d3", workout_template_id: "t1", week_from: 1, week_to: 4, day_index: 2, title: "C", video_id: "v1" },
        { id: "d1", workout_template_id: "t1", week_from: 1, week_to: 4, day_index: 1, title: "A", video_id: null },
      ],
      block_templates: [
        { id: "m2", block_id: "b2", workout_template_id: "t1", week_offset: 4 },
        { id: "m1", block_id: "b1", workout_template_id: "t1", week_offset: 0 },
      ],
    });
    expect(template).toMatchObject({ id: "t1", programId: "p1", coverWeeks: 8, progressionMd: "Semanas 1-2: técnica." });
    expect(template.days.map((day) => day.id)).toEqual(["d1", "d3", "d2"]);
    expect(template.days[1]).toEqual({ id: "d3", templateId: "t1", weekFrom: 1, weekTo: 4, dayIndex: 2, title: "C", videoId: "v1", video: null });
    expect(template.blocks).toEqual([
      { id: "m1", templateId: "t1", blockId: "b1", weekOffset: 0 },
      { id: "m2", templateId: "t1", blockId: "b2", weekOffset: 4 },
    ]);
  });
});

describe("routine writes", () => {
  it("creates a day under its routine and never moves it on update", async () => {
    const created = fakeClient({ data: { id: "d1" } });
    await createSupabaseContentRepository(created.client).saveDay("t1", { weekFrom: 1, weekTo: 4, dayIndex: 1, title: "A" });
    expect(created.calls).toMatchObject({ table: "workout_days", method: "insert", row: { workout_template_id: "t1", week_from: 1 } });
    const updated = fakeClient({ data: { id: "d1" } });
    await createSupabaseContentRepository(updated.client).saveDay("t2", { weekFrom: 1, weekTo: 4, dayIndex: 1, title: "A" }, "d1");
    expect(updated.calls.row).not.toHaveProperty("workout_template_id");
  });

  it("updates a row only under the parent it was given", async () => {
    const days = fakeClient({ data: null });
    const result = await createSupabaseContentRepository(days.client).saveDay("t1", { weekFrom: 1, weekTo: 4, dayIndex: 1, title: "A" }, "d9");
    expect(days.calls.filters).toEqual([["id", "d9"], ["workout_template_id", "t1"]]);
    expect(result).toEqual({ status: "not_found" });
    const blocks = fakeClient({ data: { id: "b1" } });
    await createSupabaseContentRepository(blocks.client).saveBlock("p1", block, "b1");
    expect(blocks.calls.filters).toEqual([["id", "b1"], ["program_id", "p1"]]);
  });

  it("reports a block of another program as not_found", async () => {
    const { client } = fakeClient({ error: pgError("RT001") });
    const result = await createSupabaseContentRepository(client).saveBlockMapping("t1", { blockId: "b9", weekOffset: 0 });
    expect(result).toEqual({ status: "not_found" });
  });

  it("does not read a table check violation on a mapping as not_found", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { client } = fakeClient({ error: pgError("23514") });
    const result = await createSupabaseContentRepository(client).saveBlockMapping("t1", { blockId: "b1", weekOffset: -1 });
    expect(result).toEqual({ status: "unavailable" });
  });

  it("reports rows beyond the routine's weeks as outside_routine", async () => {
    const repository = (error: string) => createSupabaseContentRepository(fakeClient({ error: pgError(error) }).client);
    const day = { weekFrom: 5, weekTo: 8, dayIndex: 1, title: "A" };
    expect(await repository("RT002").saveDay("t1", day)).toEqual({ status: "outside_routine" });
    expect(await repository("RT002").saveBlockMapping("t1", { blockId: "b1", weekOffset: 4 })).toEqual({ status: "outside_routine" });
    const routine = { environment: "gym", level: "basic", title: "Gym", coverWeeks: 4, progressionMd: null } as const;
    expect(await repository("RT002").saveTemplate("p1", routine, "t1")).toEqual({ status: "outside_routine" });
  });

  it("reports a block already mapped to the routine as conflict", async () => {
    const { client, calls } = fakeClient({ error: pgError("23505") });
    const result = await createSupabaseContentRepository(client).saveBlockMapping("t1", { blockId: "b1", weekOffset: 0 });
    expect(result).toEqual({ status: "conflict" });
    expect(calls.table).toBe("block_templates");
  });
});

describe("exercises", () => {
  it("maps columns to the domain", () => {
    expect(
      toExercise({
        id: "e1",
        name: "Remo",
        demo_video_id: null,
        cues_md: "Codos atrás",
        muscle_groups: ["espalda"],
        equipment: ["mancuerna"],
      }),
    ).toEqual({ id: "e1", name: "Remo", demoVideoId: null, demoVideo: null, cuesMd: "Codos atrás", muscleGroups: ["espalda"], equipment: ["mancuerna"] });
  });

  it("creates and updates an exercise without touching its demo video", async () => {
    const input = { name: "Remo", cuesMd: null, muscleGroups: ["espalda"], equipment: [] };
    const created = fakeClient({ data: { id: "e1" } });
    await createSupabaseContentRepository(created.client).saveExercise(input);
    expect(created.calls).toMatchObject({
      table: "exercises",
      method: "insert",
      row: { name: "Remo", cues_md: null, muscle_groups: ["espalda"], equipment: [] },
    });
    expect(created.calls.row).not.toHaveProperty("demo_video_id");
    const updated = fakeClient({ data: { id: "e1" } });
    await createSupabaseContentRepository(updated.client).saveExercise(input, "e1");
    expect(updated.calls.filters).toEqual([["id", "e1"]]);
  });

  it("reports an exercise that routine days use as in_use", async () => {
    const { client } = fakeClient({ error: pgError("23503") });
    expect(await createSupabaseContentRepository(client).deleteExercise("e1")).toEqual({ status: "in_use" });
  });
});

describe("videos", () => {
  it("registers a Bunny video once per guid, refreshing its title, length and thumbnail", async () => {
    const { client, calls } = fakeClient({ data: { id: "v1" } });
    const result = await createSupabaseContentRepository(client).registerVideo({
      providerId: "g1",
      libraryId: "79941",
      title: "Pierna",
      durationSeconds: 330,
      thumbnailFileName: "thumbnail_a1.jpg",
    });
    expect(result).toEqual({ status: "ok", value: "v1" });
    expect(calls).toMatchObject({
      table: "videos",
      method: "upsert",
      row: { provider: "bunny", provider_id: "g1", library_id: "79941", title: "Pierna", duration_seconds: 330, thumbnail_file_name: "thumbnail_a1.jpg" },
      options: { onConflict: "provider,provider_id" },
    });
  });

  it("links a video to a day only under its routine, and to an exercise by id", async () => {
    const days = fakeClient({ data: { id: "d1" } });
    expect(await createSupabaseContentRepository(days.client).setDayVideo("t1", "d1", "v1")).toEqual({ status: "ok", value: "d1" });
    expect(days.calls).toMatchObject({ table: "workout_days", method: "update", row: { video_id: "v1" } });
    expect(days.calls.filters).toEqual([["id", "d1"], ["workout_template_id", "t1"]]);
    const exercises = fakeClient({ data: { id: "e1" } });
    await createSupabaseContentRepository(exercises.client).setExerciseVideo("e1", null);
    expect(exercises.calls).toMatchObject({ table: "exercises", method: "update", row: { demo_video_id: null } });
  });

  it("maps the linked video of a day and of an exercise", () => {
    const video = { id: "v1", title: "Pierna", duration_seconds: 330 };
    const template = toTemplate({
      id: "t1",
      program_id: "p1",
      environment: "gym",
      level: "basic",
      title: "Gym",
      cover_weeks: 4,
      progression_md: null,
      workout_days: [
        { id: "d1", workout_template_id: "t1", week_from: 1, week_to: 4, day_index: 1, title: "A", video_id: "v1", video },
        { id: "d2", workout_template_id: "t1", week_from: 1, week_to: 4, day_index: 2, title: "B", video_id: null, video: null },
      ],
      block_templates: [],
    });
    expect(template.days.map((day) => day.video)).toEqual([{ id: "v1", title: "Pierna", durationSeconds: 330 }, null]);
    const exercise = toExercise({
      id: "e1",
      name: "Remo",
      demo_video_id: "v1",
      cues_md: null,
      muscle_groups: [],
      equipment: [],
      demo_video: video,
    });
    expect(exercise.demoVideo).toEqual({ id: "v1", title: "Pierna", durationSeconds: 330 });
  });
});

describe("library items", () => {
  const video = { id: "v1", title: "Hipopresivos básico 1", duration_seconds: 1500 };
  const row = (id: string, category: LibraryItem["category"], position: number) => ({
    id,
    category,
    position,
    level: null as LibraryItem["level"],
    body_zones: [] as string[],
    conditions: [] as string[],
    when_to_use_md: null as string | null,
    video,
  });

  it("maps columns to the domain and sorts by category and then position", () => {
    const items = toLibraryItems([
      { ...row("t1", "therapeutic", 1), level: "basic", body_zones: ["rodilla"], conditions: ["valgo"], when_to_use_md: "Si duele" },
      row("m2", "mobility", 2),
      row("h1", "hypopressive", 1),
      row("m1", "mobility", 1),
    ]);
    expect(items.map((item) => item.id)).toEqual(["h1", "m1", "m2", "t1"]);
    expect(items[3]).toEqual({
      id: "t1",
      category: "therapeutic",
      position: 1,
      level: "basic",
      bodyZones: ["rodilla"],
      conditions: ["valgo"],
      whenToUseMd: "Si duele",
      video: { id: "v1", title: "Hipopresivos básico 1", durationSeconds: 1500 },
    });
  });

  it("creates an item with its video and updates it without touching the video or the position", async () => {
    const input: LibraryItemInput = { category: "mobility", level: null, bodyZones: ["cadera"], conditions: [], whenToUseMd: null };
    const created = fakeClient({ data: { id: "l1" } });
    expect(await createSupabaseContentRepository(created.client).createLibraryItem(input, "v1")).toEqual({ status: "ok", value: "l1" });
    expect(created.calls).toMatchObject({
      table: "library_items",
      method: "insert",
      row: { video_id: "v1", category: "mobility", level: null, body_zones: ["cadera"], conditions: [], when_to_use_md: null },
    });
    expect(created.calls.row).not.toHaveProperty("position");
    const updated = fakeClient({ data: { id: "l1" } });
    await createSupabaseContentRepository(updated.client).updateLibraryItem("l1", input);
    expect(updated.calls.method).toBe("update");
    expect(updated.calls.row).not.toHaveProperty("video_id");
    expect(updated.calls.row).not.toHaveProperty("position");
    expect(updated.calls.filters).toEqual([["id", "l1"]]);
  });

  it("changes the video of an item and reports a video deleted meanwhile as not_found", async () => {
    const linked = fakeClient({ data: { id: "l1" } });
    await createSupabaseContentRepository(linked.client).setLibraryItemVideo("l1", "v2");
    expect(linked.calls).toMatchObject({ table: "library_items", method: "update", row: { video_id: "v2" } });
    const gone = fakeClient({ error: pgError("23503") });
    expect(await createSupabaseContentRepository(gone.client).createLibraryItem(
      { category: "mobility", level: null, bodyZones: [], conditions: [], whenToUseMd: null },
      "gone",
    )).toEqual({ status: "not_found" });
  });

  it("reorders a category with set_library_order, reading 22023 as stale", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const order = fakeClient({ error: pgError("22023") });
    expect(await createSupabaseContentRepository(order.client).setLibraryOrder("mobility", ["l1"])).toEqual({ status: "stale" });
    expect(order.calls.rpc).toEqual({ name: "set_library_order", args: { category: "mobility", ordered: ["l1"] } });
  });

  it("deletes an item by id", async () => {
    const { client, calls } = fakeClient({ data: [{ id: "l1" }] });
    expect(await createSupabaseContentRepository(client).deleteLibraryItem("l1")).toEqual({ status: "ok", value: undefined });
    expect(calls).toMatchObject({ table: "library_items", method: "delete", filters: [["id", "l1"]] });
  });
});

describe("day exercises", () => {
  const base = {
    workout_day_id: "d1",
    exercise_id: "e1",
    alternative_exercise_id: null,
    superset_group: null,
    sets_scheme: [],
    rest_seconds: null,
    rest_seconds_max: null,
    tempo: null,
    intensity_type: null,
    intensity_value: null,
    intensity_value_max: null,
    goal_tag: null,
    requires_review: false,
    notes_md: null,
    exercise: { name: "Remo" },
    alternative: null,
  };

  it("maps columns to the domain, sets and intensity included, sorted by position", () => {
    const rows = toDayExercises([
      {
        ...base,
        id: "x2",
        position: 2,
        alternative_exercise_id: "e2",
        alternative: { name: "Remo en máquina" },
        sets_scheme: [
          { reps: 15, count: 1, load_hint: "50%" },
          { reps: 10, reps_max: 15, count: 3 },
          { reps: "max", count: 2 },
          { seconds: 20, seconds_max: 40, count: 3 },
          { minutes: 20, count: 1, load_hint: "escaladora" },
        ],
        rest_seconds: 90,
        rest_seconds_max: 120,
        tempo: "3-1-2-0",
        intensity_type: "rpe",
        intensity_value: "7.5",
        intensity_value_max: "8.5",
        goal_tag: "strength",
        superset_group: "A",
        requires_review: true,
        notes_md: "Lento",
      },
      { ...base, id: "x1", position: 1 },
    ]);
    expect(rows.map((row) => row.id)).toEqual(["x1", "x2"]);
    expect(rows[1]).toEqual({
      id: "x2",
      dayId: "d1",
      position: 2,
      exerciseId: "e1",
      exerciseName: "Remo",
      alternativeExerciseId: "e2",
      alternativeExerciseName: "Remo en máquina",
      setsScheme: [
        { count: 1, unit: "reps", amount: 15, loadHint: "50%" },
        { count: 3, unit: "reps", amount: 10, amountMax: 15 },
        { count: 2, unit: "reps", amount: "max" },
        { count: 3, unit: "seconds", amount: 20, amountMax: 40 },
        { count: 1, unit: "minutes", amount: 20, loadHint: "escaladora" },
      ],
      restSeconds: 90,
      restSecondsMax: 120,
      tempo: "3-1-2-0",
      intensityType: "rpe",
      intensityValue: 7.5,
      intensityValueMax: 8.5,
      goalTag: "strength",
      supersetGroup: "A",
      requiresReview: true,
      notesMd: "Lento",
    });
  });

  it("reads a malformed stored sets scheme as no sets instead of failing the whole day", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const rows = toDayExercises([
      { ...base, id: "x1", position: 1, sets_scheme: null as unknown as [] },
      { ...base, id: "x2", position: 2, sets_scheme: { reps: 10 } as unknown as [] },
      {
        ...base,
        id: "x3",
        position: 3,
        sets_scheme: [
          { reps: 10, count: 3 },
          { reps: "diez", count: 1 },
          { reps: 0, count: 1 },
          { reps: 10, count: 0 },
          { reps: 10, reps_max: 8, count: 1 },
          { seconds: 30, reps: 10, count: 1 },
          { minutes: 5 },
          null,
        ] as unknown as [],
      },
    ]);
    expect(rows.map((row) => row.setsScheme)).toEqual([[], [], [{ count: 3, unit: "reps", amount: 10 }]]);
  });

  it("lists a day's exercises by position and throws when storage fails", async () => {
    const listed = fakeClient({ data: [{ ...base, id: "x1", position: 1 }] });
    const rows = await createSupabaseContentRepository(listed.client).listDayExercises("d1");
    expect(rows.map((row) => row.id)).toEqual(["x1"]);
    expect(listed.calls).toMatchObject({ table: "day_exercises", filters: [["workout_day_id", "d1"]], order: ["position"] });
    const down = fakeClient({ error: pgError("57014") });
    await expect(createSupabaseContentRepository(down.client).listDayExercises("d1")).rejects.toThrow("Could not list the day's exercises");
  });

  it("creates an exercise under its day, writing the sets as stored JSON and never the position", async () => {
    const input = {
      exerciseId: "e1",
      alternativeExerciseId: "e2",
      setsScheme: [
        { count: 1, unit: "reps", amount: 15, loadHint: "50%" },
        { count: 4, unit: "reps", amount: 10, amountMax: 15 },
        { count: 3, unit: "reps", amount: "max" },
        { count: 1, unit: "seconds", amount: 30 },
        { count: 1, unit: "minutes", amount: 20, amountMax: 30 },
      ],
      restSeconds: 60,
      restSecondsMax: 120,
      tempo: null,
      intensityType: "rir",
      intensityValue: 1,
      intensityValueMax: 2,
      goalTag: null,
      supersetGroup: null,
      requiresReview: false,
      notesMd: null,
    } as const;
    const created = fakeClient({ data: { id: "x1" } });
    expect(await createSupabaseContentRepository(created.client).saveDayExercise("d1", { ...input, setsScheme: [...input.setsScheme] })).toEqual({
      status: "ok",
      value: "x1",
    });
    expect(created.calls).toMatchObject({
      table: "day_exercises",
      method: "insert",
      row: {
        workout_day_id: "d1",
        exercise_id: "e1",
        alternative_exercise_id: "e2",
        sets_scheme: [
          { reps: 15, count: 1, load_hint: "50%" },
          { reps: 10, reps_max: 15, count: 4 },
          { reps: "max", count: 3 },
          { seconds: 30, count: 1 },
          { minutes: 20, minutes_max: 30, count: 1 },
        ],
        rest_seconds: 60,
        rest_seconds_max: 120,
        intensity_type: "rir",
        intensity_value: 1,
        intensity_value_max: 2,
      },
    });
    expect(created.calls.row).not.toHaveProperty("position");
    const updated = fakeClient({ data: { id: "x1" } });
    await createSupabaseContentRepository(updated.client).saveDayExercise("d1", { ...input, setsScheme: [] }, "x1");
    expect(updated.calls.row).not.toHaveProperty("workout_day_id");
    expect(updated.calls.filters).toEqual([["id", "x1"], ["workout_day_id", "d1"]]);
  });

  it("deletes only under its day and reorders a day with set_day_exercise_order", async () => {
    const removed = fakeClient({ data: [{ id: "x1" }] });
    expect(await createSupabaseContentRepository(removed.client).deleteDayExercise("d1", "x1")).toEqual({ status: "ok", value: undefined });
    expect(removed.calls).toMatchObject({ table: "day_exercises", method: "delete", filters: [["id", "x1"], ["workout_day_id", "d1"]] });
    const order = fakeClient({ error: pgError("22023") });
    expect(await createSupabaseContentRepository(order.client).setDayExerciseOrder("d1", ["x1"])).toEqual({ status: "stale" });
    expect(order.calls.rpc).toEqual({ name: "set_day_exercise_order", args: { day: "d1", ordered: ["x1"] } });
  });
});

describe("offers", () => {
  it("maps an offer, the whole-program one included", () => {
    expect(
      toOffer({ id: "o1", program_id: "p1", title: "Año", periods: null, price_mxn: "4490.50", access_months: 15, is_active: true }),
    ).toEqual({ id: "o1", programId: "p1", title: "Año", periods: null, priceMxn: 4490.5, accessMonths: 15, isActive: true });
  });

  it("saves an offer under its program, never moving it to another one", async () => {
    const input = { title: "Bimestre", periods: 1, priceMxn: 990, accessMonths: 6, isActive: true };
    const created = fakeClient({ data: { id: "o1" } });
    expect(await createSupabaseContentRepository(created.client).saveOffer("p1", input)).toEqual({ status: "ok", value: "o1" });
    expect(created.calls).toMatchObject({
      table: "program_offers",
      method: "insert",
      row: { program_id: "p1", title: "Bimestre", periods: 1, price_mxn: 990, access_months: 6, is_active: true },
    });
    const updated = fakeClient({ data: { id: "o1" } });
    await createSupabaseContentRepository(updated.client).saveOffer("p1", input, "o1");
    expect(updated.calls.row).not.toHaveProperty("program_id");
    expect(updated.calls.filters).toEqual([["id", "o1"], ["program_id", "p1"]]);
    const taken = fakeClient({ error: pgError("23505") });
    expect(await createSupabaseContentRepository(taken.client).saveOffer("p1", input)).toEqual({ status: "conflict" });
  });

  it("deletes only under its program and lists a program's offers", async () => {
    const removed = fakeClient({ data: [{ id: "o1" }] });
    expect(await createSupabaseContentRepository(removed.client).deleteOffer("p1", "o1")).toEqual({ status: "ok", value: undefined });
    expect(removed.calls).toMatchObject({ table: "program_offers", method: "delete", filters: [["id", "o1"], ["program_id", "p1"]] });
    const listed = fakeClient({ data: [{ id: "o1", program_id: "p1", title: "Año", periods: null, price_mxn: 1, access_months: 15, is_active: true }] });
    expect((await createSupabaseContentRepository(listed.client).listOffers("p1")).map((o) => o.id)).toEqual(["o1"]);
    expect(listed.calls).toMatchObject({ table: "program_offers", filters: [["program_id", "p1"]] });
  });

  it("reads and writes the program's months per period", async () => {
    const { client, calls } = fakeClient({ data: { id: "p1" } });
    await createSupabaseContentRepository(client).saveProgram(
      { slug: "guia-anual", title: "Guía anual", kind: "annual_guide", durationWeeks: 48, isPublished: false, monthsPerPeriod: 3 },
      "p1",
    );
    expect(calls.row).toMatchObject({ months_per_period: 3 });
  });
});
