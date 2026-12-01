import { describe, expect, it, vi } from "vitest";

import { deleteExercise, saveExercise } from "./edit-exercise";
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
