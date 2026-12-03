// Seeds the "Guía anual" program (12 blocks × 4 weeks) and the video library from guia-anual.json
// (docs/technical-spec.md §9; odd/tasks/e2-content.md S6, T5). Idempotent and additive: it only
// inserts rows that are missing, never changes or removes stored ones, so the coach's edits
// survive a second run. Library videos are read from Bunny (title and length) and registered in
// `videos` like the CMS picker does.
//
// Usage (see package.json `seed:content`):
//   SUPABASE_URL=… SUPABASE_SECRET_KEY=… BUNNY_STREAM_API_KEY=… pnpm seed:content [--remote]
// The secret key bypasses RLS: the script refuses a non-local database unless --remote is given.
// Without BUNNY_STREAM_API_KEY the library is skipped (the program is still seeded).

import { readFileSync } from "node:fs";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { createBunnyVideoLibrary, readBunnyEnv } from "../../src/features/program/infrastructure/bunny-video-library.ts";
import { blockRow, libraryItemKey, libraryItemRow, missing, parseSeedData, type SeedData, weekRow } from "./content-plan.ts";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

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
  const { slug, title, kind, durationWeeks } = seed.program;
  const found = await db.from("programs").select("id").eq("slug", slug).maybeSingle();
  if (found.error) fail(`Could not read the program: ${found.error.message}`);
  let programId = found.data?.id as string | undefined;
  const created = !programId;
  if (!programId) {
    // Unpublished: students see it only after the coach reviews it in staging (spec §9.5).
    const program = await must(
      db.from("programs").insert({ slug, title, kind, duration_weeks: durationWeeks, is_published: false }).select("id").single(),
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

async function seedLibrary(db: SupabaseClient, seed: SeedData) {
  const env = readBunnyEnv();
  if (!env) {
    console.log("Library skipped: BUNNY_STREAM_API_KEY is not set.");
    return;
  }
  const bunny = createBunnyVideoLibrary(env);
  const videoIds = new Map<string, string>();
  const skipped: string[] = [];
  for (const guid of new Set(seed.library.map((item) => item.guid))) {
    const read = await bunny.get(guid);
    if (read.status !== "ok" || !read.video.ready) {
      skipped.push(`${guid} (${read.status === "ok" ? "still processing" : read.status})`);
      continue;
    }
    const video = await must(
      db
        .from("videos")
        .upsert(
          { provider: "bunny", provider_id: guid, library_id: env.libraryId, title: read.video.title, duration_seconds: read.video.durationSeconds },
          { onConflict: "provider,provider_id" },
        )
        .select("id")
        .single(),
      `register video ${guid}`,
    );
    videoIds.set(guid, video.id as string);
  }

  const stored = await must(db.from("library_items").select("video_id, category, body_zones, conditions"), "read the library");
  const storedKeys = stored.map((row) => libraryItemKey(row.video_id, row.category, row.body_zones, row.conditions));
  const wanted = seed.library.filter((item) => videoIds.has(item.guid));
  const newItems = missing(wanted, storedKeys, (item) => libraryItemKey(videoIds.get(item.guid)!, item.category, item.bodyZones, item.conditions));
  // One by one, in the JSON order: storage places each new item last in its category.
  for (const item of newItems) {
    await must(db.from("library_items").insert(libraryItemRow(videoIds.get(item.guid)!, item)).select("id").single(), `add library video ${item.guid}`);
  }
  console.log(`Library: videos registered ${videoIds.size}; items created ${newItems.length}, kept ${wanted.length - newItems.length}; skipped ${skipped.length}.`);
  for (const line of skipped) console.log(`  Skipped ${line}`);
}

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) fail("Set SUPABASE_URL and SUPABASE_SECRET_KEY (the secret key of the target project).");
  const host = new URL(url).hostname;
  if (!LOCAL_HOSTS.has(host) && !process.argv.includes("--remote")) {
    fail(`Refusing to seed ${host}: it is not a local database. Pass --remote to seed it on purpose.`);
  }
  const seed = parseSeedData(JSON.parse(readFileSync(new URL("./guia-anual.json", import.meta.url), "utf8")));
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  console.log(`Seeding ${host} from guia-anual.json (${seed.source})`);
  await seedProgram(db, seed);
  await seedLibrary(db, seed);
}

await main();
