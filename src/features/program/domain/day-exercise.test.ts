import { describe, expect, it } from "vitest";

import { formatSetsScheme, parseDayExerciseInput, parseSetsScheme } from "./day-exercise";

const EXERCISE = "8d0a4f1e-2c4b-4c1a-9a51-6f7f0b9a1c11";

describe("parseSetsScheme", () => {
  it("reads the guide's notation: reps × sets joined by +, × or x, an optional load hint after @", () => {
    expect(parseSetsScheme(" 15×1 @50% + 10x3 ")).toEqual({
      value: [
        { reps: 15, count: 1, loadHint: "50%" },
        { reps: 10, count: 3 },
      ],
    });
    expect(parseSetsScheme("12 + 8 X 2 @ RIR 2")).toEqual({
      value: [
        { reps: 12, count: 1 },
        { reps: 8, count: 2, loadHint: "RIR 2" },
      ],
    });
  });

  it("reads an empty scheme as no sets (cardio finishers go in the notes)", () => {
    expect(parseSetsScheme("  ")).toEqual({ value: [] });
  });

  it("refuses text it cannot read and numbers outside the limits", () => {
    expect(parseSetsScheme("quince")).toEqual({ problem: "invalid" });
    expect(parseSetsScheme("15×1 +")).toEqual({ problem: "invalid" });
    expect(parseSetsScheme("15×1 @")).toEqual({ problem: "invalid" });
    expect(parseSetsScheme("0×3")).toEqual({ problem: "out_of_range" });
    expect(parseSetsScheme("10×0")).toEqual({ problem: "out_of_range" });
    expect(parseSetsScheme("1000×1")).toEqual({ problem: "out_of_range" });
    expect(parseSetsScheme("10×100")).toEqual({ problem: "out_of_range" });
  });
});

describe("formatSetsScheme", () => {
  it("writes the stored sets back in the guide's notation", () => {
    expect(formatSetsScheme([{ reps: 15, count: 1, loadHint: "50%" }, { reps: 10, count: 3 }])).toBe("15×1 @50% + 10×3");
    expect(formatSetsScheme([])).toBe("");
  });
});

describe("parseDayExerciseInput", () => {
  it("reads every field, trimming text and reading empty optional fields as none", () => {
    expect(
      parseDayExerciseInput({
        exerciseId: EXERCISE,
        setsScheme: "10×3",
        restSeconds: "90",
        tempo: " 3-1-2-0 ",
        intensityType: "rpe",
        intensityValue: "7.5",
        goalTag: "strength",
        supersetGroup: " A ",
        requiresReview: "on",
        notesMd: " Controla la bajada ",
      }),
    ).toEqual({
      ok: true,
      value: {
        exerciseId: EXERCISE,
        setsScheme: [{ reps: 10, count: 3 }],
        restSeconds: 90,
        tempo: "3-1-2-0",
        intensityType: "rpe",
        intensityValue: 7.5,
        goalTag: "strength",
        supersetGroup: "A",
        requiresReview: true,
        notesMd: "Controla la bajada",
      },
    });
    expect(parseDayExerciseInput({ exerciseId: EXERCISE })).toEqual({
      ok: true,
      value: {
        exerciseId: EXERCISE,
        setsScheme: [],
        restSeconds: null,
        tempo: null,
        intensityType: null,
        intensityValue: null,
        goalTag: null,
        supersetGroup: null,
        requiresReview: false,
        notesMd: null,
      },
    });
  });

  it("requires an exercise of the catalog", () => {
    expect(parseDayExerciseInput({ exerciseId: "" })).toEqual({ ok: false, errors: { exerciseId: "required" } });
    expect(parseDayExerciseInput({ exerciseId: "../x" })).toEqual({ ok: false, errors: { exerciseId: "invalid" } });
  });

  it("needs the intensity type and value together, each within its scale", () => {
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, intensityValue: "7" })).toEqual({
      ok: false,
      errors: { intensityType: "required" },
    });
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, intensityType: "rir" })).toEqual({
      ok: false,
      errors: { intensityValue: "required" },
    });
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, intensityType: "rpe", intensityValue: "11" })).toEqual({
      ok: false,
      errors: { intensityValue: "out_of_range" },
    });
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, intensityType: "rir", intensityValue: "1.5" })).toEqual({
      ok: false,
      errors: { intensityValue: "invalid" },
    });
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, intensityType: "pct_rm", intensityValue: "72.5" })).toMatchObject({
      ok: true,
      value: { intensityType: "pct_rm", intensityValue: 72.5 },
    });
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, intensityType: "vo2" })).toEqual({
      ok: false,
      errors: { intensityType: "invalid" },
    });
  });

  it("refuses a rest that is not a whole number of seconds up to an hour, and an unknown goal", () => {
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, restSeconds: "1.5", goalTag: "power" })).toEqual({
      ok: false,
      errors: { restSeconds: "invalid", goalTag: "invalid" },
    });
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, restSeconds: "3601" })).toEqual({
      ok: false,
      errors: { restSeconds: "out_of_range" },
    });
  });
});
