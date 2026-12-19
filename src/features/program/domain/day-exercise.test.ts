import { describe, expect, it } from "vitest";

import { blocksOutsideRpe, formatPrescribedSets, formatSetsScheme, parseDayExerciseInput, parseSetsScheme, type SetGroup } from "./day-exercise";

const EXERCISE = "8d0a4f1e-2c4b-4c1a-9a51-6f7f0b9a1c11";
const ALTERNATIVE = "8d0a4f1e-2c4b-4c1a-9a51-6f7f0b9a1c12";

const reps = (amount: number | "max", count: number, extra: Partial<SetGroup> = {}): SetGroup => ({ count, unit: "reps", amount, ...extra });

describe("parseSetsScheme", () => {
  it("reads the guide's notation: reps × sets joined by +, × or x, an optional load hint after @", () => {
    expect(parseSetsScheme(" 15×1 @50% + 10x3 ")).toEqual({ value: [reps(15, 1, { loadHint: "50%" }), reps(10, 3)] });
    expect(parseSetsScheme("12 + 8 X 2 @ RIR 2")).toEqual({ value: [reps(12, 1), reps(8, 2, { loadHint: "RIR 2" })] });
  });

  it("reads rep ranges, max reps, timed sets and durations", () => {
    expect(parseSetsScheme("10-15×4")).toEqual({ value: [reps(10, 4, { amountMax: 15 })] });
    expect(parseSetsScheme("máx×3 + MÁXIMAS + max x 2")).toEqual({ value: [reps("max", 3), reps("max", 1), reps("max", 2)] });
    expect(parseSetsScheme("20s + 30s + 40 s")).toEqual({
      value: [
        { count: 1, unit: "seconds", amount: 20 },
        { count: 1, unit: "seconds", amount: 30 },
        { count: 1, unit: "seconds", amount: 40 },
      ],
    });
    expect(parseSetsScheme("20-30min @ escaladora")).toEqual({
      value: [{ count: 1, unit: "minutes", amount: 20, amountMax: 30, loadHint: "escaladora" }],
    });
    expect(parseSetsScheme("30seg×3")).toEqual({ value: [{ count: 3, unit: "seconds", amount: 30 }] });
  });

  it("reads an empty scheme as no sets", () => {
    expect(parseSetsScheme("  ")).toEqual({ value: [] });
  });

  it("refuses text it cannot read and numbers outside the limits", () => {
    expect(parseSetsScheme("quince")).toEqual({ problem: "invalid" });
    expect(parseSetsScheme("15×1 +")).toEqual({ problem: "invalid" });
    expect(parseSetsScheme("15×1 @")).toEqual({ problem: "invalid" });
    expect(parseSetsScheme("máx s")).toEqual({ problem: "invalid" });
    expect(parseSetsScheme("0×3")).toEqual({ problem: "out_of_range" });
    expect(parseSetsScheme("10×0")).toEqual({ problem: "out_of_range" });
    expect(parseSetsScheme("1000×1")).toEqual({ problem: "out_of_range" });
    expect(parseSetsScheme("10×100")).toEqual({ problem: "out_of_range" });
    expect(parseSetsScheme("15-10×3")).toEqual({ problem: "out_of_range" });
    expect(parseSetsScheme("10-10×3")).toEqual({ problem: "out_of_range" });
    expect(parseSetsScheme("3601s")).toEqual({ problem: "out_of_range" });
    expect(parseSetsScheme("601min")).toEqual({ problem: "out_of_range" });
  });
});

describe("formatSetsScheme", () => {
  it("writes the stored sets back in the guide's notation", () => {
    expect(formatSetsScheme([reps(15, 1, { loadHint: "50%" }), reps(10, 3)])).toBe("15×1 @50% + 10×3");
    expect(formatSetsScheme([reps(10, 4, { amountMax: 15 }), reps("max", 3)])).toBe("10-15×4 + máx×3");
    expect(formatSetsScheme([{ count: 3, unit: "seconds", amount: 20, amountMax: 40 }, { count: 1, unit: "minutes", amount: 20 }])).toBe(
      "20-40s×3 + 20min×1",
    );
    expect(formatSetsScheme([])).toBe("");
  });

  it.each(["10×3 @ 2x10 kg", "30s @min 5", "30S x 3", "20 MIN", "10 -15 x4", "MÁXIMAS", "10 seg x 2 @ 10-15 kg"])(
    "reads %s the same after writing it back",
    (notation) => {
      const first = parseSetsScheme(notation);
      if (!("value" in first)) throw new Error(`${notation} did not parse`);
      expect(parseSetsScheme(formatSetsScheme(first.value))).toEqual(first);
    },
  );

  it("refuses max reps with a unit or a range, and an empty range", () => {
    expect(parseSetsScheme("máx-15")).toEqual({ problem: "invalid" });
    expect(parseSetsScheme("10 a 15")).toEqual({ problem: "invalid" });
  });

  it("reads back what it writes", () => {
    const groups: SetGroup[] = [reps(10, 4, { amountMax: 15, loadHint: "barra" }), reps("max", 3), { count: 2, unit: "seconds", amount: 30 }];
    expect(parseSetsScheme(formatSetsScheme(groups))).toEqual({ value: groups });
  });
});

describe("parseDayExerciseInput", () => {
  it("reads every field, trimming text and reading empty optional fields as none", () => {
    expect(
      parseDayExerciseInput({
        exerciseId: EXERCISE,
        setsScheme: "10×3",
        restSeconds: "90",
        restSecondsMax: "120",
        tempo: " 3-1-2-0 ",
        intensityType: "rpe",
        intensityValue: "7.5",
        intensityValueMax: "8",
        secondIntensityType: "rir",
        secondIntensityValue: "2",
        secondIntensityValueMax: "",
        perSide: "leg",
        alternativeExerciseId: ALTERNATIVE,
        goalTag: "strength",
        supersetGroup: " A ",
        requiresReview: "on",
        notesMd: " Controla la bajada ",
      }),
    ).toEqual({
      ok: true,
      value: {
        exerciseId: EXERCISE,
        setsScheme: [reps(10, 3)],
        restSeconds: 90,
        restSecondsMax: 120,
        tempo: "3-1-2-0",
        intensityType: "rpe",
        intensityValue: 7.5,
        intensityValueMax: 8,
        secondIntensityType: "rir",
        secondIntensityValue: 2,
        secondIntensityValueMax: null,
        perSide: "leg",
        alternativeExerciseId: ALTERNATIVE,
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
        restSecondsMax: null,
        tempo: null,
        intensityType: null,
        intensityValue: null,
        intensityValueMax: null,
        secondIntensityType: null,
        secondIntensityValue: null,
        secondIntensityValueMax: null,
        perSide: null,
        alternativeExerciseId: null,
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

  it("reads an intensity range on the same scale, ending above its start", () => {
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, intensityType: "rpe", intensityValue: "9", intensityValueMax: "10" })).toMatchObject({
      ok: true,
      value: { intensityValue: 9, intensityValueMax: 10 },
    });
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, intensityType: "rpe", intensityValue: "9", intensityValueMax: "9" })).toEqual({
      ok: false,
      errors: { intensityValueMax: "out_of_range" },
    });
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, intensityType: "rpe", intensityValue: "9", intensityValueMax: "11" })).toEqual({
      ok: false,
      errors: { intensityValueMax: "out_of_range" },
    });
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, intensityType: "rir", intensityValue: "1", intensityValueMax: "2.5" })).toEqual({
      ok: false,
      errors: { intensityValueMax: "invalid" },
    });
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, intensityValueMax: "10" })).toEqual({
      ok: false,
      errors: { intensityType: "required" },
    });
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, intensityType: "rpe", intensityValueMax: "10" })).toEqual({
      ok: false,
      errors: { intensityValue: "required" },
    });
  });

  it("reads a second intensity on another scale, like RIR 2 / RPE 7-8", () => {
    const rir2 = { exerciseId: EXERCISE, intensityType: "rir", intensityValue: "2" };
    expect(parseDayExerciseInput({ ...rir2, secondIntensityType: "rpe", secondIntensityValue: "7", secondIntensityValueMax: "8" })).toMatchObject({
      ok: true,
      value: { intensityType: "rir", intensityValue: 2, secondIntensityType: "rpe", secondIntensityValue: 7, secondIntensityValueMax: 8 },
    });
    expect(parseDayExerciseInput({ ...rir2, secondIntensityType: "rir", secondIntensityValue: "3" })).toEqual({
      ok: false,
      errors: { secondIntensityType: "invalid" },
    });
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, secondIntensityType: "rpe", secondIntensityValue: "7" })).toEqual({
      ok: false,
      errors: { intensityType: "required" },
    });
  });

  it("checks the second intensity like the first: type and value together, within its scale", () => {
    const rir2 = { exerciseId: EXERCISE, intensityType: "rir", intensityValue: "2" };
    expect(parseDayExerciseInput({ ...rir2, secondIntensityValue: "7" })).toEqual({
      ok: false,
      errors: { secondIntensityType: "required" },
    });
    expect(parseDayExerciseInput({ ...rir2, secondIntensityType: "rpe" })).toEqual({
      ok: false,
      errors: { secondIntensityValue: "required" },
    });
    expect(parseDayExerciseInput({ ...rir2, secondIntensityType: "rpe", secondIntensityValue: "11" })).toEqual({
      ok: false,
      errors: { secondIntensityValue: "out_of_range" },
    });
    expect(parseDayExerciseInput({ ...rir2, secondIntensityType: "rpe", secondIntensityValue: "8", secondIntensityValueMax: "7" })).toEqual({
      ok: false,
      errors: { secondIntensityValueMax: "out_of_range" },
    });
  });

  it("reads the side mark of the reps: per side, per leg or per arm", () => {
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, perSide: "arm" })).toMatchObject({ ok: true, value: { perSide: "arm" } });
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, perSide: "foot" })).toEqual({ ok: false, errors: { perSide: "invalid" } });
  });

  it("reads a rest range ending above its start, and needs its start", () => {
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, restSeconds: "120", restSecondsMax: "300" })).toMatchObject({
      ok: true,
      value: { restSeconds: 120, restSecondsMax: 300 },
    });
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, restSeconds: "120", restSecondsMax: "60" })).toEqual({
      ok: false,
      errors: { restSecondsMax: "out_of_range" },
    });
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, restSecondsMax: "300" })).toEqual({
      ok: false,
      errors: { restSeconds: "required" },
    });
  });

  it("takes an optional alternative from the catalog, other than the exercise itself", () => {
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, alternativeExerciseId: "../x" })).toEqual({
      ok: false,
      errors: { alternativeExerciseId: "invalid" },
    });
    expect(parseDayExerciseInput({ exerciseId: EXERCISE, alternativeExerciseId: EXERCISE })).toEqual({
      ok: false,
      errors: { alternativeExerciseId: "invalid" },
    });
  });
});

describe("blocksOutsideRpe", () => {
  const block = (position: number, weekOffset: number, rpeMin: number | null, rpeMax: number | null) => ({ position, weekOffset, rpeMin, rpeMax });
  const rpe = (intensityValue: number, intensityValueMax: number | null = null) => ({ intensityType: "rpe" as const, intensityValue, intensityValueMax });
  const weeks1to2 = { weekFrom: 1, weekTo: 2 };

  it("names the blocks using the day whose RPE range does not hold the prescription", () => {
    const blocks = [block(2, 4, 7, 8), block(1, 0, 6, 7)];
    expect(blocksOutsideRpe(rpe(9, 10), weeks1to2, blocks, 4)).toEqual([block(1, 0, 6, 7)]);
    expect(blocksOutsideRpe(rpe(9, 10), { weekFrom: 3, weekTo: 6 }, blocks, 4)).toEqual([block(1, 0, 6, 7), block(2, 4, 7, 8)]);
    expect(blocksOutsideRpe(rpe(6.5, 7), weeks1to2, blocks, 4)).toEqual([]);
    expect(blocksOutsideRpe(rpe(5), weeks1to2, blocks, 4)).toEqual([block(1, 0, 6, 7)]);
  });

  it("checks a day spanning two blocks against each, decimals included", () => {
    const blocks = [block(1, 0, 7, 8), block(2, 4, 8, 9)];
    const weeks3to6 = { weekFrom: 3, weekTo: 6 };
    expect(blocksOutsideRpe(rpe(7.5), weeks3to6, blocks, 4)).toEqual([block(2, 4, 8, 9)]);
    expect(blocksOutsideRpe(rpe(8.5), weeks3to6, blocks, 4)).toEqual([block(1, 0, 7, 8)]);
    expect(blocksOutsideRpe(rpe(9, 10), weeks3to6, blocks, 4)).toEqual(blocks);
    expect(blocksOutsideRpe(rpe(5), weeks1to2, [block(4, 0, 6, null)], 4)).toEqual([block(4, 0, 6, null)]);
  });

  it("checks an RPE given as the second intensity", () => {
    const rir2rpe = { intensityType: "rir" as const, intensityValue: 2, intensityValueMax: null, secondIntensityType: "rpe" as const, secondIntensityValue: 9, secondIntensityValueMax: 10 };
    expect(blocksOutsideRpe(rir2rpe, weeks1to2, [block(1, 0, 6, 7)], 4)).toEqual([block(1, 0, 6, 7)]);
    expect(blocksOutsideRpe({ ...rir2rpe, secondIntensityValue: 6, secondIntensityValueMax: 7 }, weeks1to2, [block(1, 0, 6, 7)], 4)).toEqual([]);
  });

  it("does not warn without an RPE prescription, or against a block without a range", () => {
    expect(blocksOutsideRpe({ intensityType: "rir", intensityValue: 1, intensityValueMax: null }, weeks1to2, [block(1, 0, 6, 7)], 4)).toEqual([]);
    expect(blocksOutsideRpe({ intensityType: null, intensityValue: null, intensityValueMax: null }, weeks1to2, [block(1, 0, 6, 7)], 4)).toEqual([]);
    expect(blocksOutsideRpe(rpe(10), weeks1to2, [block(11, 0, null, null)], 4)).toEqual([]);
    expect(blocksOutsideRpe(rpe(10), weeks1to2, [block(3, 0, null, 8)], 4)).toEqual([block(3, 0, null, 8)]);
  });
});

describe("formatPrescribedSets", () => {
  it("writes the sets with their side mark, like the guide: 10×3 por pierna", () => {
    expect(formatPrescribedSets({ setsScheme: [reps(10, 3)], perSide: "leg" })).toBe("10×3 por pierna");
    expect(formatPrescribedSets({ setsScheme: [{ count: 3, unit: "seconds", amount: 30 }], perSide: "side" })).toBe("30s×3 por lado");
    expect(formatPrescribedSets({ setsScheme: [reps(12, 2)], perSide: "arm" })).toBe("12×2 por brazo");
    expect(formatPrescribedSets({ setsScheme: [reps(10, 3)], perSide: null })).toBe("10×3");
    expect(formatPrescribedSets({ setsScheme: [], perSide: "leg" })).toBe("");
  });
});
