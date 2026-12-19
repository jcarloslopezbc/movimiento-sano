import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { blockRow, libraryItemInput, libraryItemKey, missing, parseSeedData, weekRow } from "./content-plan";

const GUID = "1e6aaa8f-0871-4d91-b2b3-d4972870724a";
const block = {
  position: 1,
  title: "Base y control",
  quote: "El progreso no se apura, se construye.",
  goalMd: "Aprender la técnica.",
  guidelinesMd: "- RPE 6–7/10",
  rpeMin: 6,
  rpeMax: 7,
  rirTarget: null,
  fatigueGate: null,
  progressionRule: "technique_first" as const,
  weeks: [1, 2, 3, 4].map((position) => ({ position, focusMd: null })),
};
const data = {
  source: "test",
  program: { slug: "guia-anual", title: "Guía anual", kind: "annual_guide", durationWeeks: 48 },
  blocks: [block],
  library: [{ categories: ["Movilidad articular"], guid: GUID, level: null, bodyZones: ["Cadera"], conditions: [] }],
};

describe("parseSeedData", () => {
  it("accepts the committed guide content: 12 blocks of 4 weeks and the 56 library videos", () => {
    const seed = parseSeedData(JSON.parse(readFileSync(new URL("./guia-anual.json", import.meta.url), "utf8")));
    expect(seed.blocks.map((b) => b.position)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(seed.blocks.every((b) => b.weeks.length === 4)).toBe(true);
    const perCategory = Object.groupBy(seed.library.flatMap((item) => item.categories), (name) => name);
    expect(Object.fromEntries(Object.entries(perCategory).map(([k, v]) => [k, v!.length]))).toEqual({
      Hipopresivos: 13,
      "Movilidad articular": 16,
      "Faja abdominal y suelo pélvico": 17,
      Terapéuticos: 10,
    });
  });

  it("loads the fatigue gate: 8 for blocks 4, 7 and 8, 9 for block 10, none elsewhere", () => {
    const seed = parseSeedData(JSON.parse(readFileSync(new URL("./guia-anual.json", import.meta.url), "utf8")));
    expect(seed.blocks.map((b) => b.fatigueGate)).toEqual([null, null, null, 8, null, null, 8, 8, null, 9, null, null]);
  });

  it("refuses a fatigue gate outside 1 to 10", () => {
    expect(() => parseSeedData({ ...data, blocks: [{ ...block, fatigueGate: 0 }] })).toThrow();
    expect(() => parseSeedData({ ...data, blocks: [{ ...block, fatigueGate: 11 }] })).toThrow();
  });

  it("has no ceiling on the block position", () => {
    expect(() => parseSeedData({ ...data, blocks: [{ ...block, position: 14 }] })).not.toThrow();
  });

  it("takes a program whose blocks last 8 weeks, each block with weeks 1 to 8 (odd/tasks/e24-block-length.md S10)", () => {
    const eight = { ...block, weeks: [1, 2, 3, 4, 5, 6, 7, 8].map((position) => ({ position, focusMd: null })) };
    const program = { ...data.program, weeksPerBlock: 8 };
    expect(parseSeedData({ ...data, program, blocks: [eight] }).program.weeksPerBlock).toBe(8);
    expect(() => parseSeedData({ ...data, program, blocks: [block] })).toThrow(/weeks 1 to 8/);
    expect(() => parseSeedData({ ...data, blocks: [eight] })).toThrow(/weeks 1 to 4/);
    expect(parseSeedData(data).program.weeksPerBlock).toBe(4);
    expect(() => parseSeedData({ ...data, program: { ...data.program, weeksPerBlock: 6 } })).toThrow();
  });

  it("refuses content the tables would refuse or that would seed twice", () => {
    expect(() => parseSeedData({ ...data, blocks: [{ ...block, progressionRule: "fast" }] })).toThrow();
    expect(() => parseSeedData({ ...data, blocks: [{ ...block, rpeMin: 11 }] })).toThrow();
    expect(() => parseSeedData({ ...data, blocks: [block, block] })).toThrow(/block positions/);
    expect(() => parseSeedData({ ...data, blocks: [{ ...block, weeks: block.weeks.slice(0, 3) }] })).toThrow(/weeks/);
    expect(() => parseSeedData({ ...data, library: [{ ...data.library[0], guid: "../x" }] })).toThrow();
    expect(() => parseSeedData({ ...data, library: [{ ...data.library[0], categories: [] }] })).toThrow();
    expect(() => parseSeedData({ ...data, library: [data.library[0], data.library[0]] })).toThrow(/library item/);
  });
});

describe("rows", () => {
  it("maps a block, a week and a library item to their columns", () => {
    expect(blockRow("p1", block)).toEqual({
      program_id: "p1",
      position: 1,
      title: "Base y control",
      quote: "El progreso no se apura, se construye.",
      goal_md: "Aprender la técnica.",
      guidelines_md: "- RPE 6–7/10",
      rpe_min: 6,
      rpe_max: 7,
      rir_target: null,
      fatigue_gate: null,
      progression_rule: "technique_first",
    });
    expect(weekRow("b1", { position: 3, focusMd: "Semana 3" })).toEqual({ block_id: "b1", position: 3, focus_md: "Semana 3" });
    expect(libraryItemInput(data.library[0] as never, ["c1"])).toEqual({
      categoryIds: ["c1"],
      level: null,
      bodyZones: ["Cadera"],
      conditions: [],
      whenToUseMd: null,
    });
  });

  it("keys a library item by video, categories and labels, so the same video can sit in two rows", () => {
    expect(libraryItemKey("v1", ["Movilidad articular"], ["Hombros"], [])).not.toBe(libraryItemKey("v1", ["Movilidad articular"], ["Hombros", "Columna"], []));
    expect(libraryItemKey("v1", ["Movilidad articular"], ["Columna", "Hombros"], [])).toBe(libraryItemKey("v1", ["Movilidad articular"], ["Hombros", "Columna"], []));
  });

  it("keeps only what is not stored yet, in order", () => {
    expect(missing([1, 2, 3, 4], [2, 4], (n) => String(n))).toEqual([1, 3]);
  });
});

describe("enum lists", () => {
  it("match the domain's", async () => {
    const plan = await import("./content-plan");
    const program = await import("@/features/program/domain/program");
    const routine = await import("@/features/program/domain/routine");
    expect(plan.PROGRAM_KINDS).toEqual(program.PROGRAM_KINDS);
    expect(plan.PROGRESSION_RULES).toEqual(program.PROGRESSION_RULES);
    expect(plan.TRAINING_LEVELS).toEqual(routine.TRAINING_LEVELS);
  });
});

describe("checkTarget", () => {
  it("accepts a local database and refuses any other host unless --remote is given", async () => {
    const { checkTarget } = await import("./content-plan");
    for (const url of ["http://127.0.0.1:54321", "http://localhost:54321", "http://LOCALHOST:54321", "http://[::1]:54321"]) {
      expect(checkTarget(url, false)).toMatchObject({ ok: true });
    }
    for (const url of ["https://abc.supabase.co", "http://localhost.evil.com", "http://127.0.0.1.nip.io", "http://localhost@evil.com", "http://10.0.0.5"]) {
      expect(checkTarget(url, false)).toMatchObject({ ok: false });
    }
    expect(checkTarget("https://abc.supabase.co", true)).toEqual({ ok: true, host: "abc.supabase.co" });
  });

  it("refuses a URL that carries credentials, so no error message can echo them", async () => {
    const { checkTarget } = await import("./content-plan");
    expect(checkTarget("http://user:secret@127.0.0.1:54321", false)).toMatchObject({ ok: false });
    expect(checkTarget("not a url", false)).toMatchObject({ ok: false });
  });
});

describe("guide content", () => {
  it("keeps the weekly focus only in block 3, and progression guidance in every block", () => {
    const seed = parseSeedData(JSON.parse(readFileSync(new URL("./guia-anual.json", import.meta.url), "utf8")));
    const withFocus = seed.blocks.filter((b) => b.weeks.some((w) => w.focusMd !== null)).map((b) => b.position);
    expect(withFocus).toEqual([3]);
    expect(seed.blocks.find((b) => b.position === 3)!.weeks.every((w) => w.focusMd !== null)).toBe(true);
    expect(seed.blocks.every((b) => b.guidelinesMd !== null)).toBe(true);
  });

  it("refuses a block whose RPE range is inverted", () => {
    expect(() => parseSeedData({ ...data, blocks: [{ ...block, rpeMin: 9, rpeMax: 7 }] })).toThrow(/rpeMin/);
  });
});
