// Patches the demo program of seed-demo.ts in place, without wiping anything (accounts, payments,
// enrollments and memberships stay): every empty home day receives the exercises of the gym day of
// its week, every gym day loses its day video, and every gym exercise without a demo video gets a
// random ready Bunny video. Running it again changes nothing that is already patched.
//
// Usage (see package.json `seed:demo-patch`):
//   SUPABASE_URL=… SUPABASE_SECRET_KEY=… BUNNY_STREAM_API_KEY=… pnpm seed:demo-patch [--remote]
//
// With --collapse-levels it does only this instead (odd/tasks/routine-all-levels.md): the basic home
// and gym routines become routines for every level and the intermediate and advanced copies are
// deleted. Deleting a routine deletes the workout sessions logged on its days (cascade), so the run
// stops when there are any unless --drop-history is also given.
//   SUPABASE_URL=… SUPABASE_SECRET_KEY=… pnpm seed:demo-patch [--remote] --collapse-levels [--drop-history]
//
// With --monthly-videos it does only this instead: every home day gets the real class of its month
// from the Bunny collections in demo-patch.ts (MONTHLY_VIDEOS, two weeks per month) and the program
// gets October's welcome video. Running it again sets the same videos.
//   SUPABASE_URL=… SUPABASE_SECRET_KEY=… BUNNY_STREAM_API_KEY=… pnpm seed:demo-patch [--remote] --monthly-videos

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

async function collapseLevels(db: SupabaseClient, repository: ContentRepository, programId: string) {
  const { planCollapse } = await import("./demo-patch.ts");
  const templates = await repository.listTemplates(programId);
  const plan = planCollapse(templates);
  if (plan.keep.length === 0 && plan.drop.length === 0) {
    console.log("Already one routine per environment for every level: nothing to do.");
    return;
  }
  const dropped = templates.filter((t) => plan.drop.includes(t.id));
  const dayIds = dropped.flatMap((t) => t.days.map((d) => d.id));
  if (dayIds.length > 0) {
    const { count, error } = await db.from("workout_sessions").select("id", { count: "exact", head: true }).in("workout_day_id", dayIds);
    if (error) fail(`Could not count the workout sessions: ${error.message}`);
    if ((count ?? 0) > 0 && !process.argv.includes("--drop-history")) {
      fail(`${count} workout sessions were logged on the routines to delete (${dropped.map((t) => t.title).join(", ")}). Nothing changed. Rerun with --drop-history to delete them too.`);
    }
    if ((count ?? 0) > 0) console.log(`Deleting ${count} workout sessions with their routines.`);
  }
  for (const { id, title } of plan.keep) {
    const template = templates.find((t) => t.id === id)!;
    ok(await repository.saveTemplate(programId, { environment: template.environment, level: null, title, coverWeeks: template.coverWeeks, progressionMd: template.progressionMd }, id), `make "${title}" a routine for every level`);
  }
  for (const template of dropped) ok(await repository.deleteTemplate(template.id), `delete "${template.title}"`);
  console.log(`Routines for every level: ${plan.keep.map((k) => k.title).join(", ")}. Deleted: ${dropped.length}.`);
}

async function monthlyVideos(repository: ContentRepository, programId: string, bunnyEnv: NonNullable<ReturnType<typeof readBunnyEnv>>) {
  const { MONTHLY_VIDEOS, planMonthlyVideos } = await import("./demo-patch.ts");
  const homeTemplates = (await repository.listTemplates(programId)).filter((t) => t.environment === "home");
  const bunny = createBunnyVideoLibrary(bunnyEnv);
  const library = new Map<string, Awaited<ReturnType<typeof bunny.search>> extends infer R ? (R extends { videos: (infer V)[] } ? V : never) : never>();
  for (let page = 1; ; page += 1) {
    const read = await bunny.search("", page);
    if (read.status !== "ok") fail(`Could not list the Bunny library: ${read.status}`);
    for (const video of read.videos) library.set(video.guid, video);
    if (!read.hasMore) break;
  }
  const wanted = [...new Set(MONTHLY_VIDEOS.flatMap((m) => Object.values(m.days)).filter((g): g is string => g !== null))];
  const notReady = wanted.filter((guid) => !library.get(guid)?.ready);
  if (notReady.length > 0) fail(`These Bunny videos are missing or still processing: ${notReady.join(", ")}. Nothing changed.`);
  const ids = new Map<string, string>();
  async function videoId(guid: string): Promise<string> {
    if (!ids.has(guid)) {
      const video = library.get(guid)!;
      ids.set(guid, ok(await repository.registerVideo({ providerId: video.guid, libraryId: bunnyEnv.libraryId, title: video.title, durationSeconds: video.durationSeconds, thumbnailFileName: video.thumbnailFileName }), `register video ${guid}`) as string);
    }
    return ids.get(guid)!;
  }
  let set = 0;
  for (const template of homeTemplates) {
    const plan = planMonthlyVideos(template.days.map((d) => ({ id: d.id, weekFrom: d.weekFrom, weekTo: d.weekTo, dayIndex: d.dayIndex })));
    for (const { dayId, guid } of plan.days) {
      ok(await repository.setDayVideo(template.id, dayId, guid === null ? null : await videoId(guid)), `set the video of home day ${dayId}`);
      set += 1;
    }
  }
  const { welcome } = planMonthlyVideos([]);
  if (!library.get(welcome)?.ready) fail(`The welcome video ${welcome} is missing or still processing.`);
  ok(await repository.setProgramWelcomeVideo(programId, await videoId(welcome)), "set the welcome video");
  console.log(`Home days with their month's class: ${set} in ${homeTemplates.length} home routines (${MONTHLY_VIDEOS.map((m) => `${m.month}: weeks ${m.weeks.join("-")}`).join("; ")}). Welcome: October's "BIENVENIDA".`);
}

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) fail("Set SUPABASE_URL and SUPABASE_SECRET_KEY (the secret key of the target project).");
  const target = checkTarget(url, process.argv.includes("--remote"));
  if (!target.ok) fail(target.reason);
  if (!registerTsResolve()) fail(`The patch needs Node 22.15 or newer (running ${process.version}).`);
  const collapse = process.argv.includes("--collapse-levels");
  const bunnyEnv = readBunnyEnv();
  if (!bunnyEnv && !collapse) fail("Set BUNNY_STREAM_API_KEY: the gym exercises need Bunny videos.");

  const { buildDemoPlan, pickVideos } = await import("./demo-plan.ts");
  const { copyInput, planDemoPatch } = await import("./demo-patch.ts");
  const { createSupabaseContentRepository } = await import("../../src/features/program/infrastructure/supabase-content-repository.ts");

  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const repository: ContentRepository = createSupabaseContentRepository(db);
  console.log(`Demo patch on ${target.host}`);

  const slug = buildDemoPlan().program.slug;
  const program = (await repository.listPrograms()).find((p) => p.slug === slug);
  if (!program) fail(`The program "${slug}" does not exist: run pnpm seed:demo first.`);
  if (collapse) return collapseLevels(db, repository, program.id);
  if (process.argv.includes("--monthly-videos")) return monthlyVideos(repository, program.id, bunnyEnv!);

  const templates = await repository.listTemplates(program.id);
  console.log(`Reading ${templates.reduce((n, t) => n + t.days.length, 0)} days of ${templates.length} routines…`);
  const rows = new Map<string, Awaited<ReturnType<ContentRepository["listDayExercises"]>>>();
  for (const template of templates) for (const day of template.days) rows.set(day.id, await repository.listDayExercises(day.id));
  const patch = planDemoPatch(
    templates.map((t) => ({ id: t.id, environment: t.environment, level: t.level, days: t.days.map((d) => ({ id: d.id, weekFrom: d.weekFrom, weekTo: d.weekTo, dayIndex: d.dayIndex, videoId: d.videoId, exerciseCount: rows.get(d.id)!.length })) })),
  );

  console.log(`Removing ${patch.clearVideos.length} gym day videos, then filling ${patch.copies.length} home days…`);
  for (const { templateId, dayId } of patch.clearVideos) ok(await repository.setDayVideo(templateId, dayId, null), `remove the video of gym day ${dayId}`);
  let copied = 0;
  for (const { fromDayId, toDayId } of patch.copies) {
    // In order: storage places each new row last in its day.
    for (const row of rows.get(fromDayId)!) ok(await repository.saveDayExercise(toDayId, copyInput(row)), `copy "${row.exerciseName}" to home day ${toDayId}`);
    copied += rows.get(fromDayId)!.length;
    console.log(`  home day ${patch.copies.findIndex((c) => c.toDayId === toDayId) + 1}/${patch.copies.length} filled`);
  }

  const gymExerciseIds = new Set(templates.filter((t) => t.environment === "gym").flatMap((t) => t.days.flatMap((d) => rows.get(d.id)!.map((r) => r.exerciseId))));
  const missing = (await repository.listExercises()).filter((e) => gymExerciseIds.has(e.id) && e.demoVideoId === null);
  if (missing.length > 0) {
    const bunny = createBunnyVideoLibrary(bunnyEnv!);
    const videos = [];
    for (let page = 1; ; page += 1) {
      const read = await bunny.search("", page);
      if (read.status !== "ok") fail(`Could not list the Bunny library: ${read.status}`);
      videos.push(...read.videos.filter((video) => video.ready));
      if (!read.hasMore) break;
    }
    const picked = pickVideos(videos.map((v) => v.guid), missing.length, Math.random);
    for (const [i, exercise] of missing.entries()) {
      const video = videos.find((v) => v.guid === picked[i])!;
      const videoId = ok(await repository.registerVideo({ providerId: video.guid, libraryId: bunnyEnv!.libraryId, title: video.title, durationSeconds: video.durationSeconds, thumbnailFileName: video.thumbnailFileName }), `register video ${video.guid}`);
      ok(await repository.setExerciseVideo(exercise.id, videoId as string), `set the demo video of "${exercise.name}"`);
    }
  }

  console.log(`Gym day videos removed: ${patch.clearVideos.length}. Home days filled: ${patch.copies.length} (${copied} exercise rows). Gym exercises with a new demo video: ${missing.length}.`);
}

await main();
