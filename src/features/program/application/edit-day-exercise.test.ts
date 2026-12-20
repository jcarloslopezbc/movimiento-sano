import { describe, expect, it, vi } from "vitest";

import type { DayExercise } from "../domain/day-exercise";
import type { WorkoutTemplate } from "../domain/routine";
import { deleteDayExercise, moveDayExercise, saveDayExercise } from "./edit-day-exercise";
import { fakeRepository } from "./fake-repository.test-support";
import type { WriteOutcome } from "./ports";

const EXERCISE = "8d0a4f1e-2c4b-4c1a-9a51-6f7f0b9a1c11";
const template = { id: "t1", programId: "p1", days: [{ id: "d1" }], blocks: [] } as unknown as WorkoutTemplate;
const fields = { exerciseId: EXERCISE, setsScheme: "15×1 @50% + 10×3", intensityType: "rir", intensityValue: "2" };

function row(id: string, position: number): DayExercise {
  return {
    id,
    dayId: "d1",
    position,
    exerciseName: id,
    exerciseId: EXERCISE,
    alternativeExerciseId: null,
    alternativeExerciseName: null,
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
    goalTag: null,
    supersetGroup: null,
    requiresReview: false,
    notesMd: null,
  };
}

describe("saveDayExercise", () => {
  it("saves the parsed exercise under its day, a day of the routine", async () => {
    const repository = fakeRepository({ getTemplate: vi.fn(async () => template) });
    expect(await saveDayExercise(repository, "t1", "d1", fields)).toEqual({ status: "saved", id: "new-id" });
    expect(repository.saveDayExercise).toHaveBeenCalledWith(
      "d1",
      expect.objectContaining({
        exerciseId: EXERCISE,
        setsScheme: [
          { count: 1, unit: "reps", amount: 15, loadHint: "50%" },
          { count: 3, unit: "reps", amount: 10 },
        ],
        intensityType: "rir",
        intensityValue: 2,
      }),
      undefined,
    );
    await saveDayExercise(repository, "t1", "d1", fields, "x1");
    expect(repository.saveDayExercise).toHaveBeenLastCalledWith("d1", expect.anything(), "x1");
  });

  it("reports every field problem without touching storage", async () => {
    const repository = fakeRepository({ getTemplate: vi.fn(async () => template) });
    expect(await saveDayExercise(repository, "t1", "d1", { exerciseId: "", setsScheme: "diez" })).toEqual({
      status: "invalid",
      errors: { exerciseId: "required", setsScheme: "invalid" },
    });
    expect(repository.saveDayExercise).not.toHaveBeenCalled();
  });

  it("refuses a day that is not in the routine, or a routine that is gone", async () => {
    const repository = fakeRepository({ getTemplate: vi.fn(async () => template) });
    expect(await saveDayExercise(repository, "t1", "d9", fields)).toEqual({ status: "not_found" });
    expect(await saveDayExercise(fakeRepository(), "t1", "d1", fields)).toEqual({ status: "not_found" });
    expect(repository.saveDayExercise).not.toHaveBeenCalled();
  });

  it("reports an exercise deleted meanwhile and storage failures", async () => {
    const repository = fakeRepository({
      getTemplate: vi.fn(async () => template),
      saveDayExercise: vi.fn(async () => ({ status: "not_found" }) as WriteOutcome<string>),
    });
    expect(await saveDayExercise(repository, "t1", "d1", fields)).toEqual({ status: "not_found" });
    const down = fakeRepository({
      getTemplate: vi.fn(async () => {
        throw new Error("Could not read the routine");
      }),
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await saveDayExercise(down, "t1", "d1", fields)).toEqual({ status: "unavailable" });
  });
});

describe("deleteDayExercise", () => {
  it("deletes the exercise under its day", async () => {
    const repository = fakeRepository();
    expect(await deleteDayExercise(repository, "d1", "x1")).toEqual({ status: "deleted" });
    expect(repository.deleteDayExercise).toHaveBeenCalledWith("d1", "x1");
  });
});

describe("moveDayExercise", () => {
  const stored = [row("x1", 1), row("x2", 2), row("x3", 3)];

  it("renumbers the day in the new order", async () => {
    const repository = fakeRepository({ listDayExercises: vi.fn(async () => stored) });
    expect(await moveDayExercise(repository, "d1", "x3", 0, ["x1", "x2", "x3"])).toEqual({ status: "moved" });
    expect(repository.listDayExercises).toHaveBeenCalledWith("d1");
    expect(repository.setDayExerciseOrder).toHaveBeenCalledWith("d1", ["x3", "x1", "x2"]);
  });

  it("refuses as stale a move on a list that changed or an exercise no longer in the day", async () => {
    const repository = fakeRepository({ listDayExercises: vi.fn(async () => stored) });
    expect(await moveDayExercise(repository, "d1", "x3", 0, ["x2", "x1", "x3"])).toEqual({ status: "stale" });
    expect(await moveDayExercise(repository, "d1", "x9", 0)).toEqual({ status: "stale" });
    expect(await moveDayExercise(repository, "d1", "x1", 5)).toEqual({ status: "invalid_move" });
    expect(repository.setDayExerciseOrder).not.toHaveBeenCalled();
  });

  it("reports a failed read as unavailable and a stale order from storage", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const down = fakeRepository({
      listDayExercises: vi.fn(async () => {
        throw new Error("Could not list");
      }),
    });
    expect(await moveDayExercise(down, "d1", "x1", 1)).toEqual({ status: "unavailable" });
    const stale = fakeRepository({
      listDayExercises: vi.fn(async () => stored),
      setDayExerciseOrder: vi.fn(async () => ({ status: "stale" }) as WriteOutcome),
    });
    expect(await moveDayExercise(stale, "d1", "x1", 1)).toEqual({ status: "stale" });
  });
});
