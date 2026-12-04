import { describe, expect, it } from "vitest";

import { personalRecords, type WeightedSet, weeklyTopWeights } from "./records";

function set(overrides: Partial<WeightedSet> & Pick<WeightedSet, "weightKg">): WeightedSet {
  return { exerciseId: "x-1", exerciseName: "Sentadilla", reps: 10, startedAt: "2027-01-05T15:00:00Z", blockPosition: 1, ...overrides };
}

describe("personalRecords", () => {
  it("is the heaviest set of each exercise with its reps, date and block, ordered by name", () => {
    const sets = [
      set({ weightKg: 40, reps: 12 }),
      set({ weightKg: 50, reps: 8, startedAt: "2027-01-12T15:00:00Z", blockPosition: 2 }),
      set({ exerciseId: "x-2", exerciseName: "Press", weightKg: 20, reps: 10 }),
    ];
    expect(personalRecords(sets, 2).records).toEqual([
      { exerciseId: "x-2", exerciseName: "Press", weightKg: 20, reps: 10, achievedOn: "2027-01-05", blockPosition: 1 },
      { exerciseId: "x-1", exerciseName: "Sentadilla", weightKg: 50, reps: 8, achievedOn: "2027-01-12", blockPosition: 2 },
    ]);
  });

  it("counts the records set in the current block", () => {
    const sets = [
      set({ weightKg: 50, blockPosition: 2 }),
      set({ exerciseId: "x-2", exerciseName: "Press", weightKg: 20, blockPosition: 1 }),
      set({ exerciseId: "x-3", exerciseName: "Remo", weightKg: 30, blockPosition: 2 }),
    ];
    expect(personalRecords(sets, 2).setInCurrentBlock).toBe(2);
    expect(personalRecords(sets, 3).setInCurrentBlock).toBe(0);
  });

  it("is per exercise, so a record beaten later in the block no longer counts for the earlier block", () => {
    const sets = [set({ weightKg: 60, blockPosition: 1 }), set({ weightKg: 50, blockPosition: 2 })];
    expect(personalRecords(sets, 2)).toMatchObject({ setInCurrentBlock: 0, records: [{ weightKg: 60, blockPosition: 1 }] });
  });

  it("breaks a tie at the same weight by more reps, then by the earliest set", () => {
    const sets = [
      set({ weightKg: 50, reps: 6, startedAt: "2027-01-05T15:00:00Z", blockPosition: 1 }),
      set({ weightKg: 50, reps: 8, startedAt: "2027-01-19T15:00:00Z", blockPosition: 2 }),
      set({ weightKg: 50, reps: 8, startedAt: "2027-01-26T15:00:00Z", blockPosition: 2 }),
    ];
    expect(personalRecords(sets, 2).records).toEqual([
      { exerciseId: "x-1", exerciseName: "Sentadilla", weightKg: 50, reps: 8, achievedOn: "2027-01-19", blockPosition: 2 },
    ]);
  });

  it("holds the earliest of equal sets and sets without reps lose to sets with reps", () => {
    const sets = [set({ weightKg: 50, reps: null, startedAt: "2027-01-05T15:00:00Z" }), set({ weightKg: 50, reps: 5, startedAt: "2027-01-06T15:00:00Z" })];
    expect(personalRecords(sets, 1).records[0]).toMatchObject({ reps: 5, achievedOn: "2027-01-06" });
    const equal = [set({ weightKg: 50, startedAt: "2027-01-09T15:00:00Z" }), set({ weightKg: 50, startedAt: "2027-01-02T15:00:00Z" })];
    expect(personalRecords(equal, 1).records[0]).toMatchObject({ achievedOn: "2027-01-02" });
  });

  it("ignores sets without weight (time or body weight)", () => {
    const sets = [set({ weightKg: null }), set({ weightKg: 0 }), set({ exerciseId: "x-2", exerciseName: "Plancha", weightKg: null, reps: null })];
    expect(personalRecords(sets, 1)).toEqual({ records: [], setInCurrentBlock: 0 });
  });

  it("dates a session by the Mexico City day it started", () => {
    expect(personalRecords([set({ weightKg: 50, startedAt: "2027-01-06T03:30:00Z" })], 1).records[0]!.achievedOn).toBe("2027-01-05");
  });
});

describe("weeklyTopWeights", () => {
  const TODAY = "2027-03-01";

  it("takes the heaviest set of each 7-day bucket ending today, dated by the session start", () => {
    const sets = [
      set({ weightKg: 40, startedAt: "2027-03-01T15:00:00Z" }),
      set({ weightKg: 45, reps: 8, startedAt: "2027-02-24T15:00:00Z" }),
      set({ weightKg: 42, startedAt: "2027-02-23T15:00:00Z" }),
      set({ weightKg: 30, startedAt: "2027-02-22T15:00:00Z" }),
    ];
    expect(weeklyTopWeights(sets, TODAY)).toEqual([
      {
        exerciseId: "x-1",
        exerciseName: "Sentadilla",
        points: [
          { weekStart: "2027-02-16", weekEnd: "2027-02-22", weightKg: 30, reps: 10 },
          { weekStart: "2027-02-23", weekEnd: "2027-03-01", weightKg: 45, reps: 8 },
        ],
      },
    ]);
  });

  it("leaves weeks without sets of the exercise out, and orders points oldest first", () => {
    const sets = [set({ weightKg: 40, startedAt: "2027-03-01T15:00:00Z" }), set({ weightKg: 35, startedAt: "2027-02-03T15:00:00Z" })];
    expect(weeklyTopWeights(sets, TODAY)[0]!.points).toEqual([
      { weekStart: "2027-02-02", weekEnd: "2027-02-08", weightKg: 35, reps: 10 },
      { weekStart: "2027-02-23", weekEnd: "2027-03-01", weightKg: 40, reps: 10 },
    ]);
  });

  it("keeps the last 8 weeks: day 55 is in, day 56 is out", () => {
    const sets = [set({ weightKg: 10, startedAt: "2027-01-05T15:00:00Z" }), set({ weightKg: 20, startedAt: "2027-01-04T15:00:00Z" })];
    expect(weeklyTopWeights(sets, TODAY)[0]!.points).toEqual([{ weekStart: "2027-01-05", weekEnd: "2027-01-11", weightKg: 10, reps: 10 }]);
  });

  it("ignores sets without weight and sessions after today, and lists only exercises with points, by name", () => {
    const sets = [
      set({ weightKg: null }),
      set({ exerciseId: "x-2", exerciseName: "Press", weightKg: 20, startedAt: "2027-02-27T15:00:00Z" }),
      set({ exerciseId: "x-3", exerciseName: "Remo", weightKg: 30, startedAt: "2027-03-02T15:00:00Z" }),
      set({ exerciseId: "x-4", exerciseName: "Antiguo", weightKg: 30, startedAt: "2026-06-01T15:00:00Z" }),
    ];
    expect(weeklyTopWeights(sets, TODAY).map((series) => series.exerciseName)).toEqual(["Press"]);
  });

  it("breaks a weekly tie with the most reps", () => {
    const sets = [set({ weightKg: 40, reps: 5, startedAt: "2027-02-27T15:00:00Z" }), set({ weightKg: 40, reps: 9, startedAt: "2027-02-26T15:00:00Z" })];
    expect(weeklyTopWeights(sets, TODAY)[0]!.points).toEqual([{ weekStart: "2027-02-23", weekEnd: "2027-03-01", weightKg: 40, reps: 9 }]);
  });
});
