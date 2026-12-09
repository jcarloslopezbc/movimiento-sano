import { describe, expect, it } from "vitest";

import { currentPosition, type EnrollmentClock } from "@/features/workout-session/domain/today";

import { type BlockMapInput, blockMap, unlockDate } from "./block-map";

const WHOLE: EnrollmentClock = { startsOn: "2026-12-01", unlockOffset: 0, blockFrom: null, blockTo: null, blockCount: 12 };

describe("unlockDate", () => {
  it.each([
    { clock: WHOLE, position: 1, expected: "2026-12-01" },
    { clock: WHOLE, position: 2, expected: "2026-12-29" },
    { clock: WHOLE, position: 4, expected: "2027-02-23" },
    { clock: { ...WHOLE, blockFrom: 3, blockTo: 5 }, position: 3, expected: "2026-12-01" },
    { clock: { ...WHOLE, blockFrom: 3, blockTo: 5 }, position: 5, expected: "2027-01-26" },
    { clock: { ...WHOLE, unlockOffset: 1 }, position: 2, expected: "2026-12-01" },
    { clock: { ...WHOLE, unlockOffset: 1 }, position: 3, expected: "2026-12-29" },
    { clock: { ...WHOLE, unlockOffset: -1 }, position: 1, expected: "2026-12-29" },
    { clock: { ...WHOLE, unlockOffset: 2 }, position: 1, expected: "2026-12-01" },
  ])("is $expected for block $position of $clock", ({ clock, position, expected }) => {
    expect(unlockDate(clock, position)).toBe(expected);
  });

  it("agrees with currentPosition: the day a block unlocks she reaches it, the day before she does not", () => {
    const clocks: EnrollmentClock[] = [WHOLE, { ...WHOLE, blockFrom: 3, blockTo: 8 }, { ...WHOLE, unlockOffset: 1 }, { ...WHOLE, unlockOffset: -2, blockFrom: 2, blockTo: 6 }];
    for (const clock of clocks) {
      const first = clock.blockFrom ?? 1;
      const last = clock.blockTo ?? 12;
      for (let position = first + 1; position <= last; position++) {
        const date = unlockDate(clock, position);
        expect(currentPosition(clock, date)?.blockPosition, `${JSON.stringify(clock)} block ${position}`).toBe(position);
        const before = new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
        const reached = currentPosition(clock, before)?.blockPosition ?? 0;
        expect(reached, `${JSON.stringify(clock)} block ${position} the day before`).toBeLessThan(position);
      }
    }
  });
});

const TITLES = Array.from({ length: 12 }, (_, index) => ({ position: index + 1, title: `Bloque ${index + 1}` }));

function input(overrides: Partial<BlockMapInput> = {}): BlockMapInput {
  return { clock: { ...WHOLE, blockFrom: 1, blockTo: 3 }, today: "2027-01-05", blocks: TITLES, done: () => 0, prescribed: () => 0, ...overrides };
}

describe("blockMap", () => {
  it("lists blocks 1-12 in order with their titles", () => {
    const map = blockMap(input());
    expect(map.map((entry) => entry.position)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(map[3]).toMatchObject({ title: "Bloque 4" });
  });

  it("marks past blocks completed with their sessions done and prescribed, the current one with its week, bought ones not open yet locked, the rest not purchased", () => {
    const map = blockMap(input({ done: (position) => (position === 1 ? 14 : 3), prescribed: () => 16 }));
    expect(map[0]).toEqual({ position: 1, title: "Bloque 1", status: "completed", done: 14, prescribed: 16 });
    expect(map[1]).toEqual({ position: 2, title: "Bloque 2", status: "current", weekInBlock: 2, done: 3, prescribed: 16 });
    expect(map[2]).toEqual({ position: 3, title: "Bloque 3", status: "locked", unlocksOn: "2027-01-26", daysUntilUnlock: 21 });
    expect(map[3]).toEqual({ position: 4, title: "Bloque 4", status: "not_purchased" });
    expect(map[11]).toMatchObject({ status: "not_purchased" });
  });

  it("counts one day to unlock on the eve", () => {
    const map = blockMap(input({ today: "2027-01-25" }));
    expect(map[2]).toMatchObject({ status: "locked", daysUntilUnlock: 1 });
  });

  it("a block bought later starts locked until its drip date even when earlier blocks were skipped", () => {
    const map = blockMap(input({ clock: { ...WHOLE, blockFrom: 3, blockTo: 4 }, today: "2026-12-10" }));
    expect(map[1]).toEqual({ position: 2, title: "Bloque 2", status: "not_purchased" });
    expect(map[2]).toMatchObject({ position: 3, status: "current", weekInBlock: 2 });
    expect(map[3]).toMatchObject({ position: 4, status: "locked", unlocksOn: "2026-12-29", daysUntilUnlock: 19 });
  });

  it("honors the coach's unlock offset", () => {
    const map = blockMap(input({ clock: { ...WHOLE, unlockOffset: 1, blockFrom: null, blockTo: null }, today: "2026-12-08" }));
    expect(map[0]).toMatchObject({ status: "completed" });
    expect(map[1]).toMatchObject({ status: "current", weekInBlock: 2 });
    expect(map[2]).toMatchObject({ status: "locked", unlocksOn: "2026-12-29", daysUntilUnlock: 21 });
  });

  it("keeps the last block bought current in its last week once the program time is over", () => {
    const map = blockMap(input({ today: "2027-06-01" }));
    expect(map[1]).toMatchObject({ status: "completed" });
    expect(map[2]).toMatchObject({ status: "current", weekInBlock: 4 });
  });

  it("locks every purchased block before the enrollment starts", () => {
    const map = blockMap(input({ today: "2026-11-25", clock: { ...WHOLE, blockFrom: 1, blockTo: 2 } }));
    expect(map[0]).toMatchObject({ status: "locked", unlocksOn: "2026-12-01", daysUntilUnlock: 6 });
    expect(map[1]).toMatchObject({ status: "locked", unlocksOn: "2026-12-29", daysUntilUnlock: 34 });
    expect(map[2]).toMatchObject({ status: "not_purchased" });
  });

  it("treats an open-ended enrollment as the whole program of its real block count", () => {
    const two = TITLES.slice(0, 2);
    const map = blockMap(input({ clock: { ...WHOLE, blockCount: 2 }, blocks: two, today: "2026-12-01" }));
    expect(map.map((entry) => entry.status)).toEqual(["current", "locked"]);
    const late = blockMap(input({ clock: { ...WHOLE, blockCount: 2 }, blocks: two, today: "2028-01-01" }));
    expect(late.map((entry) => entry.status)).toEqual(["completed", "current"]);
  });
});
