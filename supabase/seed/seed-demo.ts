// Demo content (odd/tasks/e10-demo-content.md): optionally wipes the content, payments, enrollments
// and student history (S1), then loads the "Mujer Fuerte" program of demo-plan.ts (S2-S5) through
// the CMS repositories: 2 blocks of 4 weeks, one home and one gym routine for every level mapped to
// both blocks, the real monthly class on every home day (demo-patch.ts), each exercise's clip of
// "Biblioteca de ejercicios" as its demo (none when there is no clip) and October's welcome on the
// welcome, the offer and the equipment.
//
// Usage (see package.json `seed:demo`):
//   SUPABASE_URL=… SUPABASE_SECRET_KEY=… BUNNY_STREAM_API_KEY=… pnpm seed:demo [--remote] [--wipe]
// The secret key bypasses RLS: the script refuses a non-local database unless --remote is given.
// --wipe deletes every row of the tables in WIPE_TABLES (programs cascade to their blocks, weeks,
// routines, days, exercise rows, mappings, offers and equipment); accounts are kept. Without
// --wipe the script refuses to run when the program already exists.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { ContentRepository } from "../../src/features/program/application/ports.ts";
import { createBunnyVideoLibrary, readBunnyEnv } from "../../src/features/program/infrastructure/bunny-video-library.ts";
import { checkTarget } from "./content-plan.ts";
import { registerTsResolve } from "./ts-resolve.ts";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function ok<T>(outcome: { status: string; value?: T }, what: string): T {
  if (outcome.status !== "ok") fail(`Could not ${what}: ${outcome.status}`);
  return outcome.value as T;
}

// The primary key column used to match every row of a table.
const KEY_COLUMN: Record<string, string> = { habit_checks: "user_id" };

async function wipe(db: SupabaseClient, tables: readonly string[]) {
  for (const table of tables) {
    const { error, count } = await db
      .from(table)
      .delete({ count: "exact" })
      .not(KEY_COLUMN[table] ?? "id", "is", null);
    if (error) fail(`Could not wipe ${table}: ${error.message}`);
    console.log(`  ${table}: ${count ?? 0} deleted`);
  }
}

// Every ready video of the Bunny library.
// The Bunny videos the demo needs, read one by one (listing the whole library can skip videos).
async function bunnyVideosByGuid(guids: readonly string[]) {
  const env = readBunnyEnv();
  if (!env) fail("Set BUNNY_STREAM_API_KEY: every day needs a Bunny video.");
  const bunny = createBunnyVideoLibrary(env);
  const videos = [];
  for (const guid of new Set(guids)) {
    const read = await bunny.get(guid);
    if (read.status === "ok" && read.video.ready) videos.push(read.video);
    else if (read.status !== "ok" && read.status !== "not_found") fail(`Could not read Bunny video ${guid}: ${read.status}`);
  }
  return videos;
}

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) fail("Set SUPABASE_URL and SUPABASE_SECRET_KEY (the secret key of the target project).");
  const target = checkTarget(url, process.argv.includes("--remote"));
  if (!target.ok) fail(target.reason);
  if (!registerTsResolve()) fail(`The demo needs Node 22.15 or newer (running ${process.version}).`);

  const { buildDemoPlan, WIPE_TABLES } = await import("./demo-plan.ts");
  const { dayExerciseInput, exerciseKey } = await import("./routine-plan.ts");
  const { createSupabaseContentRepository } = await import("../../src/features/program/infrastructure/supabase-content-repository.ts");
  const { createSupabaseWelcomeRepository } = await import("../../src/features/welcome/infrastructure/supabase-welcome-repository.ts");

  const plan = buildDemoPlan();
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const repository: ContentRepository = createSupabaseContentRepository(db);
  const welcome = createSupabaseWelcomeRepository(db);
  console.log(`Demo content on ${target.host}`);

  // Read Bunny first: a missing key or an empty library stops the run before anything is deleted.

  // Home days get the class of their month, the program October's welcome and each exercise its clip
  // of "Biblioteca de ejercicios" (demo-patch.ts); never a random video, since the library also holds
  // private client recordings. Gym days have no day video (the machines version follows the demos).
  const { planExerciseDemos, planMonthlyVideos } = await import("./demo-patch.ts");
  const homeDays = plan.routines.find((routine) => routine.template.environment === "home")!.days;
  const daySlot = (week: number, dayIndex: number) => `${week}#${dayIndex}`;
  const monthly = planMonthlyVideos(homeDays.map((day) => ({ id: daySlot(day.weekFrom, day.dayIndex), weekFrom: day.weekFrom, weekTo: day.weekTo, dayIndex: day.dayIndex })));
  const demos = planExerciseDemos(plan.exercises.map((name) => ({ id: name, name })));
  const wanted = [...monthly.days.map((d) => d.guid), monthly.welcome, ...demos.map((d) => d.guid)].filter((g): g is string => g !== null);
  const bunnyVideos = await bunnyVideosByGuid(wanted);
  const notReady = [...new Set(wanted)].filter((guid) => !bunnyVideos.some((video) => video.guid === guid));
  if (notReady.length > 0) fail(`These Bunny videos are missing or still processing: ${notReady.join(", ")}.`);

  if (process.argv.includes("--wipe")) {
    console.log("Wiping:");
    await wipe(db, WIPE_TABLES);
  } else if ((await repository.listPrograms()).some((program) => program.slug === plan.program.slug)) {
    fail(`The program "${plan.program.slug}" already exists: run with --wipe to start over.`);
  }

  const videoIds = new Map<string, string>();
  for (const guid of new Set(wanted)) {
    const video = bunnyVideos.find((v) => v.guid === guid)!;
    const stored = await db.from("videos").select("id").eq("provider", "bunny").eq("provider_id", guid).maybeSingle();
    if (stored.error) fail(`Could not read video ${guid}: ${stored.error.message}`);
    const id = stored.data?.id ?? ok(await repository.registerVideo({ providerId: guid, libraryId: readBunnyEnv()!.libraryId, title: video.title, durationSeconds: video.durationSeconds, thumbnailFileName: video.thumbnailFileName }), `register video ${guid}`);
    videoIds.set(guid, id as string);
  }
  const dayVideo = new Map(monthly.days.map((d) => [d.dayId, d.guid === null ? null : videoIds.get(d.guid)!]));
  const welcomeVideo = videoIds.get(monthly.welcome)!;
  const demoVideo = (i: number) => (demos[i]!.guid === null ? null : videoIds.get(demos[i]!.guid!)!);

  // Unpublished until everything is in place.
  const programId = ok(await repository.saveProgram({ ...plan.program, isPublished: false }), "create the program");
  const blockIds: Array<{ id: string; weekOffset: number }> = [];
  for (const { block, weeks, weekOffset } of plan.blocks) {
    const blockId = ok(await repository.saveBlock(programId, block), `create block ${block.position}`);
    for (const week of weeks) ok(await repository.saveWeek(blockId, week), `create week ${week.position} of block ${block.position}`);
    blockIds.push({ id: blockId, weekOffset });
  }

  const exerciseIds = new Map((await repository.listExercises()).map((exercise) => [exerciseKey(exercise.name), exercise.id]));
  for (const name of plan.exercises) {
    if (exerciseIds.has(exerciseKey(name))) continue;
    exerciseIds.set(exerciseKey(name), ok(await repository.saveExercise({ name, cuesMd: null, muscleGroups: [], equipment: [] }), `create the exercise "${name}"`));
  }
  for (const [i, name] of plan.exercises.entries()) ok(await repository.setExerciseVideo(exerciseIds.get(exerciseKey(name))!, demoVideo(i)), `set the demo video of "${name}"`);
  const idOf = (name: string) => exerciseIds.get(exerciseKey(name))!;

  let rows = 0;
  for (const routine of plan.routines) {
    const templateId = ok(await repository.saveTemplate(programId, routine.template), `create the routine "${routine.template.title}"`);
    for (const { exercises, ...day } of routine.days) {
      const where = `"${routine.template.title}" weeks ${day.weekFrom}-${day.weekTo} day ${day.dayIndex}`;
      const dayId = ok(await repository.saveDay(templateId, day), `create ${where}`);
      if (routine.template.environment === "home") ok(await repository.setDayVideo(templateId, dayId, dayVideo.get(daySlot(day.weekFrom, day.dayIndex)) ?? null), `set the video of ${where}`);
      // In order: storage places each new row last in its day.
      for (const row of exercises) ok(await repository.saveDayExercise(dayId, dayExerciseInput(row, idOf)), `add "${row.exercise}" to ${where}`);
      rows += exercises.length;
    }
    for (const { id, weekOffset } of blockIds) ok(await repository.saveBlockMapping(templateId, { blockId: id, weekOffset }), `map "${routine.template.title}"`);
  }

  ok(await repository.saveOffer(programId, plan.offer), "create the offer");
  await welcome.setWelcomeText(programId, plan.welcomeMd);
  for (const item of plan.equipment) await welcome.addEquipment(programId, item);
  ok(await repository.setProgramWelcomeVideo(programId, welcomeVideo), "set the welcome video");
  ok(await repository.saveProgram(plan.program, programId), "publish the program");

  console.log(
    `Program "${plan.program.title}" published: ${plan.blocks.length} blocks, ${plan.routines.length} routines (${rows} exercise rows), ${videoIds.size} videos, offer "${plan.offer.title}" at $${plan.offer.priceMxn} MXN, ${plan.equipment.length} equipment links.`,
  );
}

await main();
