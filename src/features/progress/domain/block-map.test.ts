import { describe, expect, it } from "vitest";

import { type BlockMapInput, blockMap } from "./block-map";

// Blocks 1-3 bought, the rest not.
const BLOCKS = Array.from({ length: 12 }, (_, index) => ({ position: index + 1, title: `Bloque ${index + 1}`, purchased: index < 3 }));

function input(overrides: Partial<BlockMapInput> = {}): BlockMapInput {
  return { position: { blockPosition: 2, weekInBlock: 2 }, blocks: BLOCKS, done: () => 0, prescribed: () => 0, ...overrides };
}

describe("blockMap", () => {
  it("lists every block in order with its title", () => {
    const map = blockMap(input({ blocks: [...BLOCKS].reverse() }));
    expect(map.map((entry) => entry.position)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(map[3]).toMatchObject({ title: "Bloque 4" });
  });

  it("marks past blocks completed with their sessions done and prescribed, the current one with its week, bought ones after it locked, the rest not purchased", () => {
    const map = blockMap(input({ done: (position) => (position === 1 ? 14 : 3), prescribed: () => 16 }));
    expect(map[0]).toEqual({ position: 1, title: "Bloque 1", status: "completed", done: 14, prescribed: 16 });
    expect(map[1]).toEqual({ position: 2, title: "Bloque 2", status: "current", weekInBlock: 2, done: 3, prescribed: 16 });
    expect(map[2]).toEqual({ position: 3, title: "Bloque 3", status: "locked", opensAfterBlock: 2 });
    expect(map[3]).toEqual({ position: 4, title: "Bloque 4", status: "not_purchased" });
    expect(map[11]).toMatchObject({ status: "not_purchased" });
  });

  // odd/tasks/e21-week-by-completion.md S9: "Se abre al terminar el bloque N", no date.
  it("a bought block two blocks ahead opens after the block before it", () => {
    const map = blockMap(input({ position: { blockPosition: 1, weekInBlock: 3 } }));
    expect(map[1]).toEqual({ position: 2, title: "Bloque 2", status: "locked", opensAfterBlock: 1 });
    expect(map[2]).toEqual({ position: 3, title: "Bloque 3", status: "locked", opensAfterBlock: 2 });
  });

  it("a block bought later starts as the current one when earlier blocks were not bought", () => {
    const later = BLOCKS.map((block) => ({ ...block, purchased: block.position === 3 || block.position === 4 }));
    const map = blockMap(input({ blocks: later, position: { blockPosition: 3, weekInBlock: 1 } }));
    expect(map[1]).toEqual({ position: 2, title: "Bloque 2", status: "not_purchased" });
    expect(map[2]).toMatchObject({ position: 3, status: "current", weekInBlock: 1 });
    expect(map[3]).toMatchObject({ position: 4, status: "locked", opensAfterBlock: 3 });
  });

  // Review R3-001: purchases with a gap (a manual grant). The button never moves into a block she did not
  // buy, so a block after the gap opens only when her coach moves her.
  it("a bought block after a block she did not buy opens with her coach, not after that block", () => {
    const gap = BLOCKS.map((block) => ({ ...block, purchased: block.position <= 3 || block.position === 6 }));
    const map = blockMap(input({ blocks: gap }));
    expect(map[5]).toEqual({ position: 6, title: "Bloque 6", status: "locked", opensAfterBlock: null });
  });

  it("a block bought before her current one but skipped by the coach counts as completed", () => {
    const map = blockMap(input({ position: { blockPosition: 3, weekInBlock: 1 } }));
    expect(map.slice(0, 3).map((entry) => entry.status)).toEqual(["completed", "completed", "current"]);
  });
});
