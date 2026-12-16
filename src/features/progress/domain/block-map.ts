// The map of the program's blocks (odd/tasks/e8-progress.md S4): which ones she has finished, which one
// she is in, which ones she bought and are not open yet, and which ones she has not bought. Her
// position is the stored one (odd/tasks/e21-week-by-completion.md S2), the same the database's
// `block_unlocked` reads, so a bought block after hers opens when she finishes the block before it (S9).

import type { Position } from "@/features/workout-session/domain/today";

export type BlockMapEntry = { position: number; title: string } & (
  | { status: "completed"; done: number; prescribed: number }
  | { status: "current"; weekInBlock: number; done: number; prescribed: number }
  // The block whose end opens it; null after a block she did not buy (only her coach moves her there).
  | { status: "locked"; opensAfterBlock: number | null }
  | { status: "not_purchased" }
);

export type BlockMapInput = {
  position: Position;
  // Every block of the program and whether one of her enrollments bought it (`program_outline`).
  blocks: { position: number; title: string; purchased: boolean }[];
  // Distinct sessions completed in a block, and days prescribed by her routine for the block's 4 weeks.
  done: (position: number) => number;
  prescribed: (position: number) => number;
};

export function blockMap({ position: current, blocks, done, prescribed }: BlockMapInput): BlockMapEntry[] {
  const bought = new Set(blocks.filter((block) => block.purchased).map((block) => block.position));
  return [...blocks]
    .sort((a, b) => a.position - b.position)
    .map(({ position, title, purchased }): BlockMapEntry => {
      if (!purchased) return { position, title, status: "not_purchased" };
      if (position < current.blockPosition) return { position, title, status: "completed", done: done(position), prescribed: prescribed(position) };
      if (position === current.blockPosition) {
        return { position, title, status: "current", weekInBlock: current.weekInBlock, done: done(position), prescribed: prescribed(position) };
      }
      return { position, title, status: "locked", opensAfterBlock: bought.has(position - 1) ? position - 1 : null };
    });
}
