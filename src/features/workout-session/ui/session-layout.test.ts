import { describe, expect, it } from "vitest";

import type { SetGroup } from "@/features/program/domain/day-exercise";

import { countPlannedSets, savedSetKeys, supersetRails } from "./session-layout";

const reps = (count: number): SetGroup => ({ count, unit: "reps", amount: 10 });
const logged = (setIndex: number) => ({ setIndex });

describe("countPlannedSets", () => {
  it("adds the planned sets of every exercise", () => {
    expect(countPlannedSets([{ setsScheme: [reps(3)] }, { setsScheme: [reps(2), { count: 1, unit: "seconds", amount: 30 }] }])).toBe(6);
  });

  it("is zero for a day without exercises", () => {
    expect(countPlannedSets([])).toBe(0);
  });
});

describe("savedSetKeys", () => {
  it("keys every saved set of the plan by exercise and set index", () => {
    const exercises = [
      { id: "a", setsScheme: [reps(3)], loggedSets: [logged(1), logged(2)] },
      { id: "b", setsScheme: [reps(2)], loggedSets: [logged(1)] },
    ];
    expect(savedSetKeys(exercises)).toEqual(["a:1", "a:2", "b:1"]);
  });

  it("leaves out saved sets beyond the plan (the coach shortened the scheme)", () => {
    expect(savedSetKeys([{ id: "a", setsScheme: [reps(2)], loggedSets: [logged(1), logged(3)] }])).toEqual(["a:1"]);
  });
});

describe("supersetRails", () => {
  it("marks the first exercise of each consecutive superset group and its members", () => {
    const rails = supersetRails([{ supersetGroup: null }, { supersetGroup: "A" }, { supersetGroup: "A" }, { supersetGroup: "B" }, { supersetGroup: null }]);
    expect(rails).toEqual([
      { group: null, first: false },
      { group: "A", first: true },
      { group: "A", first: false },
      { group: "B", first: true },
      { group: null, first: false },
    ]);
  });

  it("starts a new rail when the same letter comes back after another exercise", () => {
    expect(supersetRails([{ supersetGroup: "A" }, { supersetGroup: null }, { supersetGroup: "A" }]).map((rail) => rail.first)).toEqual([true, false, true]);
  });
});
