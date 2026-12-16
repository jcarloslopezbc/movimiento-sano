import { describe, expect, it } from "vitest";

import { accessToday, missingDays, nextDayIndex, nextPosition, programWeekEndsOn, routineWeek } from "./today";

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


// odd/tasks/e21-week-by-completion.md S4.
describe("nextPosition", () => {
  it("is the next week of the same block before week 4", () => {
    expect(nextPosition({ blockPosition: 2, weekInBlock: 1 }, [])).toEqual({ blockPosition: 2, weekInBlock: 2 });
    expect(nextPosition({ blockPosition: 2, weekInBlock: 3 }, [])).toEqual({ blockPosition: 2, weekInBlock: 4 });
  });

  it("is week 1 of the next block after week 4 only when she bought it", () => {
    expect(nextPosition({ blockPosition: 2, weekInBlock: 4 }, [1, 2, 3])).toEqual({ blockPosition: 3, weekInBlock: 1 });
    expect(nextPosition({ blockPosition: 2, weekInBlock: 4 }, [1, 2])).toBeNull();
    expect(nextPosition({ blockPosition: 2, weekInBlock: 4 }, [1, 2, 4])).toBeNull();
  });
});

// odd/tasks/e21-week-by-completion.md S5.
describe("missingDays", () => {
  it("lists the days of the week not completed, in order", () => {
    expect(missingDays([3, 1, 2, 5], [2])).toEqual([1, 3, 5]);
    expect(missingDays([1, 2], [1, 2])).toEqual([]);
    expect(missingDays([], [1])).toEqual([]);
  });
});
