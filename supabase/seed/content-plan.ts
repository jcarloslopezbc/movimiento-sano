// Seed content for the program and the video library (docs/technical-spec.md §9; odd/tasks/e2-content.md
// S6, T5). Pure: validates the committed JSON and maps it to table rows; seed-content.ts does the I/O.
//
// Runs under plain Node (type stripping), so it imports nothing that needs a bundler. The enum lists
// mirror the database and src/features/program/domain (content-plan.test.ts checks they match).

import { z } from "zod";

export const PROGRAM_KINDS = ["annual_guide", "core_sano", "mujer_fuerte"] as const;
export const PROGRESSION_RULES = [
  "single_variable",
  "fatigue_gate",
  "technique_first",
  "weekly_wave",
  "load_priority",
  "volume_priority",
  "deload",
] as const;
export const TRAINING_LEVELS = ["basic", "intermediate", "advanced"] as const;

const BUNNY_GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const rpe = z.number().min(1).max(10).nullable();

const weekSchema = z.object({ position: z.number().int().min(1).max(8), focusMd: z.string().min(1).nullable() });

const blockSchema = z.object({
  position: z.number().int().min(1),
  title: z.string().min(1),
  quote: z.string().min(1).nullable(),
  goalMd: z.string().min(1).nullable(),
  guidelinesMd: z.string().min(1).nullable(),
  rpeMin: rpe,
  rpeMax: rpe,
  rirTarget: z.number().int().min(0).max(10).nullable(),
  fatigueGate: z.number().int().min(1).max(10).nullable(),
  progressionRule: z.enum(PROGRESSION_RULES),
  // Why the chosen rule needs the coach's review; never stored.
  reviewNote: z.string().optional(),
  weeks: z.array(weekSchema),
});

const libraryItemSchema = z.object({
  // Category names, not ids: the seed creates the ones the library does not have yet.
  categories: z.array(z.string().trim().min(1)).min(1),
  guid: z.string().regex(BUNNY_GUID),
  level: z.enum(TRAINING_LEVELS).nullable(),
  bodyZones: z.array(z.string().min(1)),
  conditions: z.array(z.string().min(1)),
});

const seedSchema = z.object({
  source: z.string(),
  program: z.object({
    slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    title: z.string().min(1),
    kind: z.enum(PROGRAM_KINDS),
    durationWeeks: z.number().int().min(1),
    // How many weeks every block lasts (programs.weeks_per_block).
    weeksPerBlock: z.union([z.literal(4), z.literal(8)]).default(4),
  }),
  blocks: z.array(blockSchema),
  library: z.array(libraryItemSchema),
});

export type SeedData = z.infer<typeof seedSchema>;
export type SeedBlock = SeedData["blocks"][number];
export type SeedWeek = SeedBlock["weeks"][number];
export type SeedLibraryItem = SeedData["library"][number];

function assertUnique<T>(items: readonly T[], key: (item: T) => string, what: string) {
  const seen = new Set<string>();
  for (const item of items) {
    const k = key(item);
    if (seen.has(k)) throw new Error(`Repeated ${what}: ${k}`);
    seen.add(k);
  }
}

// Throws on anything the tables would refuse, and on rows that would be seeded twice.
export function parseSeedData(json: unknown): SeedData {
  const data = seedSchema.parse(json);
  assertUnique(data.blocks, (block) => String(block.position), "block positions");
  for (const block of data.blocks) {
    const length = data.program.weeksPerBlock;
    const positions = block.weeks.map((week) => week.position).sort((a, b) => a - b);
    const expected = Array.from({ length }, (_, i) => i + 1);
    if (positions.join() !== expected.join()) throw new Error(`Block ${block.position} must have weeks 1 to ${length}`);
    if (block.rpeMin !== null && block.rpeMax !== null && block.rpeMin > block.rpeMax) {
      throw new Error(`Block ${block.position}: rpeMin is above rpeMax`);
    }
  }
  assertUnique(data.library, (item) => libraryItemKey(item.guid, item.categories, item.bodyZones, item.conditions), "library item");
  return data;
}

export function blockRow(programId: string, block: SeedBlock) {
  return {
    program_id: programId,
    position: block.position,
    title: block.title,
    quote: block.quote,
    goal_md: block.goalMd,
    guidelines_md: block.guidelinesMd,
    rpe_min: block.rpeMin,
    rpe_max: block.rpeMax,
    rir_target: block.rirTarget,
    fatigue_gate: block.fatigueGate,
    progression_rule: block.progressionRule,
  };
}

export function weekRow(blockId: string, week: SeedWeek) {
  return { block_id: blockId, position: week.position, focus_md: week.focusMd };
}

// The item as the program repository takes it. No position: storage places each new item last in
// each of its categories, so items keep the JSON order.
export function libraryItemInput(item: SeedLibraryItem, categoryIds: string[]) {
  return { categoryIds, level: item.level, bodyZones: item.bodyZones, conditions: item.conditions, whenToUseMd: null };
}

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

// The seed writes with a secret key that bypasses RLS: only a local database unless the caller
// asks for a remote one on purpose. A URL with credentials is refused so no error can echo them.
export function checkTarget(url: string, remoteAllowed: boolean): { ok: true; host: string } | { ok: false; reason: string } {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, reason: "SUPABASE_URL is not a valid URL." };
  }
  if (parsed.username || parsed.password) return { ok: false, reason: "SUPABASE_URL must not carry credentials." };
  if (!LOCAL_HOSTS.has(parsed.hostname) && !remoteAllowed) {
    return { ok: false, reason: `Refusing to seed ${parsed.hostname}: it is not a local database. Pass --remote to seed it on purpose.` };
  }
  return { ok: true, host: parsed.hostname };
}

// A library item has no natural key: the same video can be listed twice under different labels
// (the guide does this), so the key is the video, the categories and the labels in any order.
export function libraryItemKey(video: string, categories: readonly string[], bodyZones: readonly string[], conditions: readonly string[]): string {
  const sorted = (values: readonly string[]) => [...values].sort().join("|");
  return [video, sorted(categories), sorted(bodyZones), sorted(conditions)].join("#");
}

// Wanted items whose key is not stored yet, in their order. The seed only adds: it never changes
// or removes what is stored, so the coach's edits survive a second run.
export function missing<T>(wanted: readonly T[], storedKeys: Iterable<string | number>, key: (item: T) => string): T[] {
  const stored = new Set([...storedKeys].map(String));
  return wanted.filter((item) => !stored.has(key(item)));
}
