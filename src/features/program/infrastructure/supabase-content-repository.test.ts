import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { createSupabaseContentRepository, toFailure, toProgramOutline } = await import("./supabase-content-repository");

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
          progression_rule: "technique_first",
        },
      ],
    });

    expect(outline).toMatchObject({ id: "p1", durationWeeks: 48, isPublished: true });
    expect(outline.blocks.map((block) => block.id)).toEqual(["b1", "b2"]);
    expect(outline.blocks[0]).toMatchObject({ programId: "p1", quote: "q", rpeMin: null, weeks: [] });
    expect(outline.blocks[1]).toMatchObject({ rpeMin: 6.5, rpeMax: 7, rirTarget: 2, progressionRule: "weekly_wave" });
    expect(outline.blocks[1]?.weeks).toEqual([
      { id: "w1", blockId: "b2", position: 1, focusMd: "Control" },
      { id: "w2", blockId: "b2", position: 2, focusMd: null },
    ]);
  });
});

// Minimal stand-in for the query builder: records the table, the written row and the rpc call.
function fakeClient(result: { data?: unknown; error?: PostgrestError | null }) {
  const calls: { table?: string; method?: string; row?: unknown; rpc?: unknown } = {};
  const chain = {
    update: (row: unknown) => ((calls.method = "update"), (calls.row = row), chain),
    insert: (row: unknown) => ((calls.method = "insert"), (calls.row = row), chain),
    eq: () => chain,
    select: () => chain,
    maybeSingle: async () => ({ data: result.data ?? null, error: result.error ?? null }),
    single: async () => ({ data: result.data ?? null, error: result.error ?? null }),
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
