import { describe, expect, it } from "vitest";

import { accessToday, currentPosition, nextDayIndex, programWeekEndsOn, routineWeek } from "./today";

const WHOLE = { startsOn: "2026-12-01", unlockOffset: 0, blockFrom: null, blockTo: null, blockCount: 12 };

describe("currentPosition", () => {
  it("still starts block 1 on a program with no blocks yet, so onboarding and \"Tu rutina se está preparando\" show", () => {
    expect(currentPosition({ startsOn: "2026-12-01", unlockOffset: 0, blockFrom: null, blockTo: null, blockCount: 0 }, "2026-12-01")).toEqual({ blockPosition: 1, weekInBlock: 1 });
  });

  it("is nothing before the enrollment starts", () => {
    expect(currentPosition(WHOLE, "2026-11-30")).toBeNull();
  });

  it("counts 28-day blocks and 7-day weeks from the start", () => {
    expect(currentPosition(WHOLE, "2026-12-01")).toEqual({ blockPosition: 1, weekInBlock: 1 });
    expect(currentPosition(WHOLE, "2026-12-08")).toEqual({ blockPosition: 1, weekInBlock: 2 });
    expect(currentPosition(WHOLE, "2026-12-28")).toEqual({ blockPosition: 1, weekInBlock: 4 });
    expect(currentPosition(WHOLE, "2026-12-29")).toEqual({ blockPosition: 2, weekInBlock: 1 });
  });

  it("starts at her first block bought and stays on her last block, in its last week, after the range", () => {
    const range = { ...WHOLE, blockFrom: 3, blockTo: 4 };
    expect(currentPosition(range, "2026-12-01")).toEqual({ blockPosition: 3, weekInBlock: 1 });
    expect(currentPosition(range, "2026-12-29")).toEqual({ blockPosition: 4, weekInBlock: 1 });
    expect(currentPosition(range, "2027-02-01")).toEqual({ blockPosition: 4, weekInBlock: 4 });
  });

  it("applies the coach's unlock offset to the block, not to the week", () => {
    expect(currentPosition({ ...WHOLE, unlockOffset: 1 }, "2026-12-08")).toEqual({ blockPosition: 2, weekInBlock: 2 });
    expect(currentPosition({ ...WHOLE, unlockOffset: -1 }, "2026-12-08")).toBeNull();
  });

  it("never passes the program's last block", () => {
    expect(currentPosition(WHOLE, "2028-01-01")).toEqual({ blockPosition: 12, weekInBlock: 4 });
    expect(currentPosition({ ...WHOLE, blockCount: 2 }, "2027-03-01")).toEqual({ blockPosition: 2, weekInBlock: 4 });
  });

  it("drips on past block 12 in a longer program", () => {
    const long = { ...WHOLE, blockCount: 14 };
    expect(currentPosition(long, "2027-12-01")).toEqual({ blockPosition: 14, weekInBlock: 1 });
    expect(currentPosition(long, "2029-01-01")).toEqual({ blockPosition: 14, weekInBlock: 4 });
  });
});

describe("routineWeek", () => {
  it("adds the block's offset in the routine", () => {
    expect(routineWeek(0, 1)).toBe(1);
    expect(routineWeek(4, 3)).toBe(7);
  });
});

describe("nextDayIndex", () => {
  it("is the first day of the week without a completed session", () => {
    expect(nextDayIndex([1, 2, 3, 4], [])).toBe(1);
    expect(nextDayIndex([1, 2, 3, 4], [1, 3])).toBe(2);
    expect(nextDayIndex([4, 2, 1], [1])).toBe(2);
  });

  it("is the last day once every day is completed, and nothing without days", () => {
    expect(nextDayIndex([1, 2], [1, 2])).toBe(2);
    expect(nextDayIndex([], [])).toBeNull();
  });
});

describe("accessToday", () => {
  it("is the date in Mexico City", () => {
    expect(accessToday(new Date("2026-12-05T05:30:00Z"))).toBe("2026-12-04");
    expect(accessToday(new Date("2026-12-05T06:30:00Z"))).toBe("2026-12-05");
  });
});

// odd/tasks/e20-offline-today.md S2 (stale copy notice): her program weeks are 7-day windows from the
// day she started, in Mexico City dates.
describe("programWeekEndsOn", () => {
  it("gives the last day of the program week that holds today", () => {
    expect(programWeekEndsOn("2026-12-01", "2026-12-01")).toBe("2026-12-07");
    expect(programWeekEndsOn("2026-12-01", "2026-12-07")).toBe("2026-12-07");
    expect(programWeekEndsOn("2026-12-01", "2026-12-08")).toBe("2026-12-14");
    expect(programWeekEndsOn("2026-11-28", "2026-12-31")).toBe("2027-01-01");
  });
});

