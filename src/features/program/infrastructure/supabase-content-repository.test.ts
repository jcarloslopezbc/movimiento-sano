import type { PostgrestError } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { toFailure, toProgramOutline } = await import("./supabase-content-repository");

const pgError = (code: string) => ({ code, message: "m", details: "", hint: "", name: "PostgrestError" }) as PostgrestError;

describe("toFailure", () => {
  it.each([
    ["23505", "conflict"],
    ["23503", "in_use"],
    ["42501", "forbidden"],
    ["22023", "stale"],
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
