// Seeds the "Guía anual" program (12 blocks × 4 weeks) and the video library from guia-anual.json
// (docs/technical-spec.md §9; odd/tasks/e2-content.md S6, T5), then the base gym routine from
// rutina-gym-base.json (odd/tasks/e2-routine-standard.md S6, S7, T3). Idempotent and additive: it only
// inserts rows that are missing, never changes or removes stored ones, so the coach's edits
// survive a second run (supabase/seed/README.md lists the keys). Missing library videos are read
// from Bunny (title and length) and registered in `videos`.
//
// Usage (see package.json `seed:content`):
//   SUPABASE_URL=… SUPABASE_SECRET_KEY=… BUNNY_STREAM_API_KEY=… pnpm seed:content [--remote]
// The secret key bypasses RLS: the script refuses a non-local database unless --remote is given.
// Without BUNNY_STREAM_API_KEY the library is skipped (the program is still seeded). Exits with 2
// when some library videos could not be seeded.
//
// The routine goes through the CMS repository and its domain parsers, which import each other
// without the ".ts" extension (the bundler resolves them): a resolve hook adds it for this script,
// and those modules are imported after it is registered.

import { readFileSync } from "node:fs";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { ContentRepository } from "../../src/features/program/application/ports.ts";
import { createBunnyVideoLibrary, readBunnyEnv } from "../../src/features/program/infrastructure/bunny-video-library.ts";
import { blockRow, checkTarget, libraryItemInput, missing, parseSeedData, type SeedData, weekRow } from "./content-plan.ts";
import { registerTsResolve } from "./ts-resolve.ts";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function must<T>(query: PromiseLike<{ data: T; error: { message: string } | null }>, what: string): Promise<Exclude<T, null>> {
  const { data, error } = await query;
  if (error || data === null) fail(`Could not ${what}: ${error?.message ?? "no data"}`);
  return data as Exclude<T, null>;
}

async function seedProgram(db: SupabaseClient, seed: SeedData) {
  const { slug, title, kind, durationWeeks, weeksPerBlock } = seed.program;
  const found = await db.from("programs").select("id").eq("slug", slug).maybeSingle();
  if (found.error) fail(`Could not read the program: ${found.error.message}`);
  let programId = found.data?.id as string | undefined;
  const created = !programId;
  if (!programId) {
    // Unpublished: students see it only after the coach reviews it in staging (spec §9.5).
    const program = await must(
      db.from("programs").insert({ slug, title, kind, duration_weeks: durationWeeks, weeks_per_block: weeksPerBlock, is_published: false }).select("id").single(),
      "create the program",
    );
    programId = program.id as string;
  }

  const storedBlocks = await must(db.from("blocks").select("id, position").eq("program_id", programId), "read the blocks");
  const newBlocks = missing(seed.blocks, storedBlocks.map((b) => b.position), (b) => String(b.position));
  for (const block of newBlocks) {
    await must(db.from("blocks").insert(blockRow(programId, block)).select("id").single(), `create block ${block.position}`);
  }
  const blocks = await must(db.from("blocks").select("id, position").eq("program_id", programId), "read the blocks");
  const blockIds = new Map(blocks.map((b) => [b.position as number, b.id as string]));

  let weeksCreated = 0;
  for (const block of seed.blocks) {
    const blockId = blockIds.get(block.position)!;
    const stored = await must(db.from("weeks").select("position").eq("block_id", blockId), `read the weeks of block ${block.position}`);
    const newWeeks = missing(block.weeks, stored.map((w) => w.position), (w) => String(w.position));
    if (newWeeks.length > 0) {
      await must(db.from("weeks").insert(newWeeks.map((week) => weekRow(blockId, week))).select("id"), `create weeks of block ${block.position}`);
      weeksCreated += newWeeks.length;
    }
  }
  console.log(`Program "${title}": ${created ? "created" : "kept"}; blocks created ${newBlocks.length}, kept ${seed.blocks.length - newBlocks.length}; weeks created ${weeksCreated}.`);
  for (const block of seed.blocks) {
    if (block.reviewNote) console.log(`  Review block ${block.position} (${block.progressionRule}): ${block.reviewNote}`);
  }
}

// Returns how many guide videos could not be seeded (missing or still processing in Bunny).
async function seedLibrary(db: SupabaseClient, seed: SeedData): Promise<number> {
  const env = readBunnyEnv();
  if (!env) {
    console.log("Library skipped: BUNNY_STREAM_API_KEY is not set.");
    return 0;
  }
  if (!registerTsResolve()) {
    console.error(`Library skipped: it needs Node 22.15 or newer (running ${process.version}).`);
    process.exitCode = 2;
    return 0;
  }
  const { createSupabaseContentRepository } = await import("../../src/features/program/infrastructure/supabase-content-repository.ts");
  const repository: ContentRepository = createSupabaseContentRepository(db);
  const bunny = createBunnyVideoLibrary(env);
  const guids = [...new Set(seed.library.map((item) => item.guid))];

  // Videos already registered (by the CMS picker or an earlier run) keep their stored title and
  // length; only missing ones are read from Bunny and inserted.
  const known = await must(db.from("videos").select("id, provider_id").eq("provider", "bunny").in("provider_id", guids), "read the videos");
  const videoIds = new Map(known.map((video) => [video.provider_id as string, video.id as string]));
  const skipped: string[] = [];
  let registered = 0;
  for (const guid of guids.filter((g) => !videoIds.has(g))) {
    const read = await bunny.get(guid);
    if (read.status !== "ok" || !read.video.ready) {
      skipped.push(`${guid} (${read.status === "ok" ? "still processing" : read.status})`);
      continue;
    }
    const video = await must(
      db
        .from("videos")
        .insert({
          provider: "bunny",
          provider_id: guid,
          library_id: env.libraryId,
          title: read.video.title,
          duration_seconds: read.video.durationSeconds,
          thumbnail_file_name: read.video.thumbnailFileName,
        })
        .select("id")
        .single(),
      `register video ${guid}`,
    );
    videoIds.set(guid, video.id as string);
    registered += 1;
  }

  // A video already in the library is left as the coach has it (labels, level, category, or
  // removed and re-added): items are added only for videos the library does not hold yet.
  const inLibrary = await must(db.from("library_items").select("video_id"), "read the library");
  const held = new Set(inLibrary.map((row) => row.video_id as string));
  const wanted = seed.library.filter((item) => videoIds.has(item.guid));
  const newItems = missing(wanted, held, (item) => videoIds.get(item.guid)!);
  // Categories by name: the ones the library lacks are created (last), the coach's order is kept.
  const categoryIds = new Map((await repository.listLibraryCategories()).map((category) => [category.name.trim().toLowerCase(), category.id]));
  for (const name of new Set(newItems.flatMap((item) => item.categories))) {
    if (categoryIds.has(name.toLowerCase())) continue;
    const created = await repository.saveLibraryCategory({ name });
    if (created.status !== "ok") throw new Error(`Could not create the library category "${name}": ${created.status}`);
    categoryIds.set(name.toLowerCase(), created.value);
  }
  // One by one, in the JSON order: storage places each new item last in each of its categories.
  for (const item of newItems) {
    const ids = item.categories.map((name) => categoryIds.get(name.toLowerCase())!);
    const outcome = await repository.createLibraryItem(libraryItemInput(item, ids), videoIds.get(item.guid)!);
    if (outcome.status !== "ok") throw new Error(`Could not add library video ${item.guid}: ${outcome.status}`);
  }
  console.log(
    `Library: videos registered ${registered}, already stored ${videoIds.size - registered}; items created ${newItems.length}, kept ${wanted.length - newItems.length}; skipped ${skipped.length}.`,
  );
  for (const line of skipped) console.log(`  Skipped ${line}`);
  return skipped.length;
}

// The base gym routine of the program, built through the CMS repository. A routine with the same
// title already in the program is kept untouched (the coach may have edited it). Catalog exercises
// are matched by name ignoring case and only added, never edited. A routine that fails half way is
// removed again so the next run does not mistake it for a finished one.
async function seedRoutine(db: SupabaseClient) {
  if (!registerTsResolve()) {
    console.error(`Routine skipped: it needs Node 22.15 or newer (running ${process.version}).`);
    process.exitCode = 2;
    return;
  }
  const { exerciseKey, dayExerciseInput, parseRoutinePlan } = await import("./routine-plan.ts");
  const { createSupabaseContentRepository } = await import("../../src/features/program/infrastructure/supabase-content-repository.ts");
  const plan = parseRoutinePlan(JSON.parse(readFileSync(new URL("./rutina-gym-base.json", import.meta.url), "utf8")));
  const repository: ContentRepository = createSupabaseContentRepository(db);

  const program = await must(db.from("programs").select("id").eq("slug", plan.programSlug).maybeSingle(), "read the program");
  const programId = program.id as string;
  const existing = (await repository.listTemplates(programId)).find((template) => template.title === plan.routine.title);
  if (existing) {
    console.log(`Routine "${plan.routine.title}": kept (${existing.days.length} days).`);
    return;
  }

  const ids = new Map((await repository.listExercises()).map((exercise) => [exerciseKey(exercise.name), exercise.id]));
  let exercisesCreated = 0;
  for (const name of plan.exercises) {
    if (ids.has(exerciseKey(name))) continue;
    const saved = await repository.saveExercise({ name, cuesMd: null, muscleGroups: [], equipment: [] });
    if (saved.status !== "ok") fail(`Could not create the exercise "${name}": ${saved.status}`);
    ids.set(exerciseKey(name), saved.value);
    exercisesCreated += 1;
  }
  const idOf = (name: string) => ids.get(exerciseKey(name))!;

  const template = await repository.saveTemplate(programId, plan.routine);
  if (template.status !== "ok") fail(`Could not create the routine: ${template.status}`);
  try {
    for (const day of plan.days) {
      const { exercises, ...input } = day;
      const saved = await repository.saveDay(template.value, input);
      if (saved.status !== "ok") throw new Error(`day ${day.dayIndex} of weeks ${day.weekFrom}-${day.weekTo}: ${saved.status}`);
      // In order: storage places each new row last in its day.
      for (const row of exercises) {
        const created = await repository.saveDayExercise(saved.value, dayExerciseInput(row, idOf));
        if (created.status !== "ok") throw new Error(`"${row.exercise}" of day ${day.dayIndex}, weeks ${day.weekFrom}-${day.weekTo}: ${created.status}`);
      }
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const removed = await repository.deleteTemplate(template.value);
    if (removed.status !== "ok") {
      fail(`Could not create the routine (${reason}), nor remove it again (${removed.status}): delete "${plan.routine.title}" in the CMS before the next run.`);
    }
    fail(`Could not create the routine (removed again): ${reason}`);
  }
  const rows = plan.days.reduce((total, day) => total + day.exercises.length, 0);
  console.log(`Routine "${plan.routine.title}": created (${plan.days.length} days, ${rows} exercise rows); catalog exercises created ${exercisesCreated}, kept ${plan.exercises.length - exercisesCreated}. Mapped to no block.`);
}

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) fail("Set SUPABASE_URL and SUPABASE_SECRET_KEY (the secret key of the target project).");
  const target = checkTarget(url, process.argv.includes("--remote"));
  if (!target.ok) fail(target.reason);
  const { host } = target;
  const seed = parseSeedData(JSON.parse(readFileSync(new URL("./guia-anual.json", import.meta.url), "utf8")));
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  console.log(`Seeding ${host} from guia-anual.json (${seed.source})`);
  await seedProgram(db, seed);
  const skipped = await seedLibrary(db, seed);
  await seedRoutine(db);
  // An incomplete library must not look like a successful run (exit code 2; rerun when Bunny has them).
  if (skipped > 0) process.exitCode = 2;
}

await main();
