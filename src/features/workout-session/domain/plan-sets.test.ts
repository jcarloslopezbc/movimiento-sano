import { describe, expect, it } from "vitest";

import type { SetGroup } from "@/features/program/domain/day-exercise";

import { planSets } from "./plan-sets";

describe("planSets", () => {
  it("expands each group into one numbered row per set, with its target", () => {
    const scheme: SetGroup[] = [
      { count: 1, unit: "reps", amount: 15 },
      { count: 2, unit: "reps", amount: 10, amountMax: 12 },
      { count: 1, unit: "reps", amount: "max" },
      { count: 1, unit: "seconds", amount: 30 },
    ];
    expect(planSets(scheme)).toEqual([
      { setIndex: 1, unit: "reps", target: "15" },
      { setIndex: 2, unit: "reps", target: "10-12" },
      { setIndex: 3, unit: "reps", target: "10-12" },
      { setIndex: 4, unit: "reps", target: null },
      { setIndex: 5, unit: "seconds", target: "30" },
    ]);
  });

  it("logs minutes in seconds", () => {
    expect(planSets([{ count: 1, unit: "minutes", amount: 20, amountMax: 30 }])).toEqual([{ setIndex: 1, unit: "minutes", target: "1200-1800" }]);
  });
});
