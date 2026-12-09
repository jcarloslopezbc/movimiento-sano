// The map of the program's blocks (odd/tasks/e8-progress.md S4): which ones she has finished, which one
// she is in, which ones she bought and are not open yet, and which ones she has not bought.
// The unlock date comes from the same drip as `currentPosition` (and the database's
// `block_unlocked`), so the map and the Today screen cannot disagree.

import { currentPosition, type EnrollmentClock } from "@/features/workout-session/domain/today";

import { addDays, daysBetween } from "./dates";

const DAYS_PER_BLOCK = 28;

// The day a block opens: `startsOn + 28 x (position - first - unlockOffset)` days, never before `startsOn`.
export function unlockDate(clock: EnrollmentClock, position: number): string {
  const first = clock.blockFrom ?? 1;
  return addDays(clock.startsOn, DAYS_PER_BLOCK * Math.max(0, position - first - clock.unlockOffset));
}

export type BlockMapEntry = { position: number; title: string } & (
  | { status: "completed"; done: number; prescribed: number }
  | { status: "current"; weekInBlock: number; done: number; prescribed: number }
  | { status: "locked"; unlocksOn: string; daysUntilUnlock: number }
  | { status: "not_purchased" }
);

export type BlockMapInput = {
  clock: EnrollmentClock;
  today: string; // YYYY-MM-DD in Mexico City
  blocks: { position: number; title: string }[];
  // Distinct sessions completed in a block, and days prescribed by her routine for the block's 4 weeks.
  done: (position: number) => number;
  prescribed: (position: number) => number;
};

export function blockMap({ clock, today, blocks, done, prescribed }: BlockMapInput): BlockMapEntry[] {
  const current = currentPosition(clock, today);
  const first = clock.blockFrom ?? 1;
  const lastBlock = clock.blockCount ?? Number.POSITIVE_INFINITY;
  const last = Math.min(clock.blockTo ?? lastBlock, lastBlock);
  return [...blocks]
    .sort((a, b) => a.position - b.position)
    .map(({ position, title }): BlockMapEntry => {
      if (position < first || position > last) return { position, title, status: "not_purchased" };
      if (current && position < current.blockPosition) return { position, title, status: "completed", done: done(position), prescribed: prescribed(position) };
      if (current && position === current.blockPosition) {
        return { position, title, status: "current", weekInBlock: current.weekInBlock, done: done(position), prescribed: prescribed(position) };
      }
      const unlocksOn = unlockDate(clock, position);
      return { position, title, status: "locked", unlocksOn, daysUntilUnlock: daysBetween(today, unlocksOn) };
    });
}
