import { describe, expect, it, vi } from "vitest";

import { deleteExercise, saveExercise, setExerciseLibraryCategories } from "./edit-exercise";
import { fakeRepository } from "./fake-repository.test-support";
import type { WriteOutcome } from "./ports";

describe("saveExercise", () => {
  const raw = { name: "Hip thrust", cuesMd: "Mentón **adentro**", muscleGroups: "glúteos", equipment: "barra, banco" };

  it("creates an exercise with its lists", async () => {
    const repository = fakeRepository();
    expect(await saveExercise(repository, raw)).toEqual({ status: "saved", id: "new-id" });
    expect(repository.saveExercise).toHaveBeenCalledWith(
      { name: "Hip thrust", cuesMd: "Mentón **adentro**", muscleGroups: ["glúteos"], equipment: ["barra", "banco"] },
      undefined,
    );
  });

  it("updates an exercise by id", async () => {
    const repository = fakeRepository();
    await saveExercise(repository, raw, "e1");
    expect(repository.saveExercise).toHaveBeenCalledWith(expect.objectContaining({ name: "Hip thrust" }), "e1");
  });

  it("returns field errors without writing", async () => {
    const repository = fakeRepository();
    expect(await saveExercise(repository, { ...raw, name: "" })).toEqual({ status: "invalid", errors: { name: "required" } });
    expect(repository.saveExercise).not.toHaveBeenCalled();
  });

  it("reports an exercise deleted meanwhile", async () => {
    const repository = fakeRepository({ saveExercise: vi.fn(async () => ({ status: "not_found" }) as WriteOutcome<string>) });
    expect(await saveExercise(repository, raw, "gone")).toEqual({ status: "not_found" });
  });
});

describe("deleteExercise", () => {
  it("deletes an exercise", async () => {
    const repository = fakeRepository();
    expect(await deleteExercise(repository, "e1")).toEqual({ status: "deleted" });
    expect(repository.deleteExercise).toHaveBeenCalledWith("e1");
  });

  it("refuses an exercise that routine days use", async () => {
    const repository = fakeRepository({ deleteExercise: vi.fn(async () => ({ status: "in_use" }) as WriteOutcome) });
    expect(await deleteExercise(repository, "e1")).toEqual({ status: "in_use" });
  });
});

describe("setExerciseLibraryCategories", () => {
  const A = "eb1c4f77-0cda-46be-b47d-1118ad7c2ffe";
  const B = "0b5f1a2e-7c3d-4a8e-9f10-2d4c6e8a0b12";

  it("replaces the categories of the exercise, repeats kept once", async () => {
    const repository = fakeRepository();
    expect(await setExerciseLibraryCategories(repository, "e1", [A, B, A])).toEqual({ status: "saved" });
    expect(repository.setExerciseLibraryCategories).toHaveBeenCalledWith("e1", [A, B]);
  });

  it("accepts none, which removes the exercise from the library", async () => {
    const repository = fakeRepository();
    expect(await setExerciseLibraryCategories(repository, "e1", [])).toEqual({ status: "saved" });
    expect(repository.setExerciseLibraryCategories).toHaveBeenCalledWith("e1", []);
  });

  it("refuses an id that is not a uuid without writing", async () => {
    const repository = fakeRepository();
    expect(await setExerciseLibraryCategories(repository, "e1", ["yoga"])).toEqual({ status: "invalid" });
    expect(repository.setExerciseLibraryCategories).not.toHaveBeenCalled();
  });

  it("reports an exercise or category deleted meanwhile", async () => {
    const repository = fakeRepository({ setExerciseLibraryCategories: vi.fn(async () => ({ status: "not_found" }) as WriteOutcome) });
    expect(await setExerciseLibraryCategories(repository, "e1", [A])).toEqual({ status: "not_found" });
  });
});
