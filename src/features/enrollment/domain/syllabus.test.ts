import { describe, expect, it } from "vitest";

import type { PreviewBlock } from "./storefront";
import { buildPreviewSyllabus, buildSyllabus, syllabusStateLabel, themeKey } from "./syllabus";

// Two blocks of 4 weeks: she bought and unlocked block 1, block 2 is not bought.
const outline = [
  { position: 1, title: "Fuerza 01", purchased: true, unlocked: true },
  { position: 2, title: "Fuerza 02", purchased: false, unlocked: false },
];
const base = { weeksPerBlock: 4, blocks: outline, unpublishedWeeks: [], themes: {}, position: null };

describe("buildSyllabus (enrolled)", () => {
  it("marks her current block and week En curso, and the other readable weeks Disponible", () => {
    const syllabus = buildSyllabus({ ...base, position: { blockPosition: 1, weekInBlock: 2 } });
    expect(syllabus.currentBlockPosition).toBe(1);
    expect(syllabus.blocks[0]).toMatchObject({ position: 1, title: "Fuerza 01", state: "current" });
    expect(syllabus.blocks[0]!.weeks.map((week) => week.state)).toEqual(["available", "current", "available", "available"]);
    // Current wins over available (and over unpublished would be impossible: her week is published).
    expect(syllabus.blocks[0]!.weeks[1]).toMatchObject({ position: 2, state: "current", focusMd: null });
  });

  it("shows a block she bought but has not reached as Próximamente, with all its weeks Próximamente", () => {
    const syllabus = buildSyllabus({
      ...base,
      blocks: [outline[0]!, { position: 2, title: "Fuerza 02", purchased: true, unlocked: false }],
      position: { blockPosition: 1, weekInBlock: 1 },
    });
    expect(syllabus.blocks[1]).toMatchObject({ position: 2, title: "Fuerza 02", state: "upcoming" });
    expect(syllabus.blocks[1]!.weeks.map((week) => week.state)).toEqual(["upcoming", "upcoming", "upcoming", "upcoming"]);
  });

  it("keeps a week she has not bought Bloqueado, and never attaches a theme to it", () => {
    const syllabus = buildSyllabus({ ...base, themes: { [themeKey(2, 1)]: "Foco oculto" } });
    expect(syllabus.blocks[1]).toMatchObject({ position: 2, state: "locked" });
    expect(syllabus.blocks[1]!.weeks.map((week) => week.state)).toEqual(["locked", "locked", "locked", "locked"]);
    expect(syllabus.blocks[1]!.weeks.map((week) => week.focusMd)).toEqual([null, null, null, null]);
  });

  it("marks an unpublished week of an unlocked block Próximamente and strips its theme", () => {
    const syllabus = buildSyllabus({
      ...base,
      unpublishedWeeks: [{ blockPosition: 1, week: 3 }],
      themes: { [themeKey(1, 3)]: "Foco no publicado", [themeKey(1, 4)]: "Foco publicado" },
    });
    expect(syllabus.blocks[0]!.weeks[2]).toMatchObject({ position: 3, state: "upcoming", focusMd: null });
    // A published week of the same unlocked block keeps her theme.
    expect(syllabus.blocks[0]!.weeks[3]).toMatchObject({ position: 4, state: "available", focusMd: "Foco publicado" });
  });

  it("attaches the theme only to weeks she may read (available or current)", () => {
    const syllabus = buildSyllabus({
      ...base,
      themes: { [themeKey(1, 1)]: "Foco uno", [themeKey(1, 2)]: "Foco dos" },
      position: { blockPosition: 1, weekInBlock: 2 },
    });
    expect(syllabus.blocks[0]!.weeks[0]).toMatchObject({ state: "available", focusMd: "Foco uno" });
    expect(syllabus.blocks[0]!.weeks[1]).toMatchObject({ state: "current", focusMd: "Foco dos" });
  });

  it("has no current block before she starts, and lists every block anyway", () => {
    const syllabus = buildSyllabus(base);
    expect(syllabus.currentBlockPosition).toBeNull();
    expect(syllabus.blocks.map((block) => block.state)).toEqual(["available", "locked"]);
    expect(syllabus.blocks[0]!.weeks.map((week) => week.state)).toEqual(["available", "available", "available", "available"]);
  });

  it("orders the blocks by position even when the outline arrives unordered", () => {
    const syllabus = buildSyllabus({ ...base, blocks: [...outline].reverse() });
    expect(syllabus.blocks.map((block) => block.position)).toEqual([1, 2]);
  });

  it("lists no weeks without a week count (the program row was not readable)", () => {
    const syllabus = buildSyllabus({ ...base, weeksPerBlock: 0 });
    expect(syllabus.blocks[0]!.weeks).toEqual([]);
  });
});

describe("buildPreviewSyllabus (not bought or waiting)", () => {
  const preview: PreviewBlock[] = [
    { position: 1, title: "Fuerza 01", goal: "Ganar fuerza", weeks: [
      { position: 1, published: true, days: [] },
      { position: 2, published: false, days: [] },
    ] },
    { position: 2, title: "Fuerza 02", goal: null, weeks: [{ position: 1, published: true, days: [] }] },
  ];

  it("marks every block Bloqueado and never carries a theme", () => {
    const syllabus = buildPreviewSyllabus(preview);
    expect(syllabus.currentBlockPosition).toBeNull();
    expect(syllabus.blocks.map((block) => block.state)).toEqual(["locked", "locked"]);
    expect(syllabus.blocks.flatMap((block) => block.weeks.map((week) => week.focusMd))).toEqual([null, null, null]);
    expect(syllabus.blocks[0]!.weeks[0]).toMatchObject({ position: 1, state: "locked" });
  });

  it("says Próximamente on a week the program has not published", () => {
    const syllabus = buildPreviewSyllabus(preview);
    expect(syllabus.blocks[0]!.weeks[1]).toMatchObject({ position: 2, state: "upcoming", focusMd: null });
  });

  it("returns an empty syllabus without a preview (a pre-sale buyer still waits for hers)", () => {
    expect(buildPreviewSyllabus([])).toEqual({ blocks: [], currentBlockPosition: null });
  });
});

describe("syllabusStateLabel", () => {
  it("names the four states in Spanish", () => {
    expect(syllabusStateLabel("current")).toBe("En curso");
    expect(syllabusStateLabel("available")).toBe("Disponible");
    expect(syllabusStateLabel("upcoming")).toBe("Próximamente");
    expect(syllabusStateLabel("locked")).toBe("Bloqueado");
  });
});
