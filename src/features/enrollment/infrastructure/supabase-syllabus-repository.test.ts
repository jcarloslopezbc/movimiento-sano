import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { readEnrolledSyllabus } from "./supabase-syllabus-repository";

// A session client for the syllabus reads: RPCs answer per function name, table queries resolve
// like the real thenable builder, and `maybeSingle` answers per table.
function fakeClient(config: { rpc?: Record<string, unknown>; tables?: Record<string, unknown[]>; rows?: Record<string, unknown | null> } = {}) {
  const tables: string[] = [];
  const client = {
    rpc: vi.fn(async (name: string) => ({ data: config.rpc?.[name] ?? [], error: null })),
    from: (table: string) => {
      tables.push(table);
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        in: () => chain,
        then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
          Promise.resolve({ data: config.tables?.[table] ?? [], error: null }).then(resolve, reject),
      };
      chain.maybeSingle = async () => ({ data: config.rows?.[table] ?? null, error: null });
      return chain;
    },
  };
  return { supabase: client as unknown as SupabaseClient, rpc: client.rpc, tables };
}

describe("readEnrolledSyllabus", () => {
  it("builds the syllabus from the outline, the unpublished weeks, the readable themes and the weeks per block", async () => {
    const client = fakeClient({
      rpc: {
        program_outline: [
          { period: 1, block_position: 2, block_title: "Fuerza 02", purchased: true, unlocked: false },
          { period: 1, block_position: 1, block_title: "Fuerza 01", purchased: true, unlocked: true },
        ],
        program_unpublished_weeks: [{ block_position: 1, week: 3 }],
      },
      tables: {
        blocks: [
          { id: "b1", position: 1 },
          { id: "b2", position: 2 },
        ],
        weeks: [
          { block_id: "b1", position: 1, focus_md: "Foco uno" },
          { block_id: "b2", position: 1, focus_md: "Nunca legible" },
        ],
      },
    });
    const syllabus = await readEnrolledSyllabus(client.supabase, { id: "p1", weeksPerBlock: 4 }, { blockPosition: 1, weekInBlock: 2 });
    // The outline arrives unordered; the syllabus keeps the block order.
    expect(syllabus?.blocks.map((block) => block.position)).toEqual([1, 2]);
    expect(syllabus?.blocks[0]).toMatchObject({ title: "Fuerza 01", state: "current" });
    expect(syllabus?.blocks[0]!.weeks.map((week) => week.state)).toEqual(["available", "current", "upcoming", "available"]);
    // The theme travels only for the unlocked block; block 2 is not unlocked under RLS.
    expect(syllabus?.blocks[0]!.weeks[0]!.focusMd).toBe("Foco uno");
    expect(syllabus?.blocks[1]!.weeks.map((week) => week.focusMd)).toEqual([null, null, null, null]);
    // With the weeks per block already loaded, the programs table stays untouched.
    expect(client.tables).toEqual(["blocks", "weeks"]);
    expect(client.rpc).toHaveBeenCalledWith("program_outline", { program: "p1" });
    expect(client.rpc).toHaveBeenCalledWith("program_unpublished_weeks", { program: "p1" });
  });

  it("is null without an outline (not bought, or a pre-sale waiting for its start), reading nothing else", async () => {
    const client = fakeClient({});
    expect(await readEnrolledSyllabus(client.supabase, { id: "p1", weeksPerBlock: 4 }, null)).toBeNull();
    expect(client.rpc).toHaveBeenCalledTimes(1);
    expect(client.tables).toEqual([]);
  });

  it("reads weeks_per_block from the programs table when the storefront did not carry it", async () => {
    const client = fakeClient({ rpc: { program_outline: [{ period: 1, block_position: 1, block_title: "Fuerza 01", purchased: true, unlocked: true }] }, rows: { programs: { weeks_per_block: 6 } } });
    const syllabus = await readEnrolledSyllabus(client.supabase, { id: "p1", weeksPerBlock: null }, null);
    expect(syllabus?.blocks[0]!.weeks.map((week) => week.position)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(client.tables).toContain("programs");
  });

  it("attaches no theme when RLS returns no blocks of hers, and never reads weeks then", async () => {
    const client = fakeClient({ rpc: { program_outline: [{ period: 1, block_position: 1, block_title: "Fuerza 01", purchased: true, unlocked: false }] } });
    const syllabus = await readEnrolledSyllabus(client.supabase, { id: "p1", weeksPerBlock: 2 }, null);
    expect(syllabus?.blocks[0]!.state).toBe("upcoming");
    expect(syllabus?.blocks[0]!.weeks.map((week) => week.focusMd)).toEqual([null, null]);
    expect(client.tables).toEqual(["blocks"]);
  });
});
