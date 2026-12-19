import { describe, expect, it, vi } from "vitest";

import type { ProgramOutline } from "../domain/program";
import { deleteProgram, moveBlock, saveBlock, saveProgram, saveWeek } from "./edit-program";
import { fakeRepository } from "./fake-repository.test-support";
import type { WriteOutcome } from "./ports";

const program = { slug: "guia-anual", title: "Guía anual", kind: "annual_guide", durationWeeks: "48", monthsPerPeriod: "2", weeksPerBlock: "4" };

describe("saveProgram", () => {
  it("saves a valid program and returns its id", async () => {
    const repository = fakeRepository();
    expect(await saveProgram(repository, program)).toEqual({ status: "saved", id: "new-id" });
    expect(repository.saveProgram).toHaveBeenCalledWith(
      { slug: "guia-anual", title: "Guía anual", kind: "annual_guide", durationWeeks: 48, isPublished: false, monthsPerPeriod: 2, weeksPerBlock: 4 },
      undefined,
    );
  });

  it("updates when given an id", async () => {
    const repository = fakeRepository();
    await saveProgram(repository, program, "p1");
    expect(repository.saveProgram).toHaveBeenCalledWith(expect.any(Object), "p1");
  });

  it("returns field errors without touching storage", async () => {
    const repository = fakeRepository();
    expect(await saveProgram(repository, { ...program, slug: "" })).toEqual({
      status: "invalid",
      errors: { slug: "required" },
    });
    expect(repository.saveProgram).not.toHaveBeenCalled();
  });

  it.each([
    ["conflict", { status: "slug_taken" }],
    ["forbidden", { status: "forbidden" }],
    ["not_found", { status: "not_found" }],
    ["unavailable", { status: "unavailable" }],
  ] as const)("maps a %s outcome", async (status, expected) => {
    const repository = fakeRepository({ saveProgram: vi.fn(async () => ({ status }) as WriteOutcome<string>) });
    expect(await saveProgram(repository, program)).toEqual(expected);
  });
});

describe("saveBlock and saveWeek", () => {
  it("saves a block under its program", async () => {
    const repository = fakeRepository();
    const result = await saveBlock(repository, "p1", { position: "1", title: "Block 1", progressionRule: "deload" });
    expect(result).toEqual({ status: "saved", id: "new-id" });
    expect(repository.saveBlock).toHaveBeenCalledWith("p1", expect.objectContaining({ position: 1 }), undefined);
  });

  it("reports a taken block position", async () => {
    const repository = fakeRepository({ saveBlock: vi.fn(async () => ({ status: "conflict" }) as WriteOutcome<string>) });
    expect(await saveBlock(repository, "p1", { position: "1", title: "B", progressionRule: "deload" })).toEqual({
      status: "position_taken",
    });
  });

  it("reports a taken week position and invalid weeks", async () => {
    const repository = fakeRepository({ saveWeek: vi.fn(async () => ({ status: "conflict" }) as WriteOutcome<string>) });
    expect(await saveWeek(repository, "b1", { position: "2" })).toEqual({ status: "position_taken" });
    expect(await saveWeek(repository, "b1", { position: "9" })).toEqual({
      status: "invalid",
      errors: { position: "out_of_range" },
    });
  });

  // odd/tasks/e24-block-length.md S6: the block's program sets how many weeks it edits.
  it("edits week 5-8 only in a block of an 8-week program", async () => {
    expect(await saveWeek(fakeRepository(), "b1", { position: "5" })).toEqual({ status: "invalid", errors: { position: "out_of_range" } });
    const eight = fakeRepository({ getWeeksPerBlockOfBlock: vi.fn(async () => 8) });
    expect(await saveWeek(eight, "b1", { position: "8" })).toEqual({ status: "saved", id: "new-id" });
    expect(await saveWeek(eight, "b1", { position: "9" })).toEqual({ status: "invalid", errors: { position: "out_of_range" } });
  });

  it("reports a week of a block that no longer exists", async () => {
    const repository = fakeRepository({ getWeeksPerBlockOfBlock: vi.fn(async () => null) });
    expect(await saveWeek(repository, "gone", { position: "1" })).toEqual({ status: "not_found" });
  });
});

describe("deleteProgram", () => {
  it("refuses to delete a program with enrollments", async () => {
    const repository = fakeRepository({ deleteProgram: vi.fn(async () => ({ status: "in_use" }) as WriteOutcome) });
    expect(await deleteProgram(repository, "p1")).toEqual({ status: "in_use" });
  });

  it("deletes a program", async () => {
    expect(await deleteProgram(fakeRepository(), "p1")).toEqual({ status: "deleted" });
  });
});

describe("moveBlock", () => {
  const outline = {
    id: "p1",
    blocks: [{ id: "b1" }, { id: "b2" }, { id: "b3" }],
  } as unknown as ProgramOutline;

  it("moves the named block to the target index and stores every block's order", async () => {
    const repository = fakeRepository({ getProgramOutline: vi.fn(async () => outline) });
    expect(await moveBlock(repository, "p1", "b1", 2)).toEqual({ status: "moved" });
    expect(repository.setBlockOrder).toHaveBeenCalledWith("p1", ["b2", "b3", "b1"]);
  });

  it("reports a failed read of the program as unavailable instead of throwing", async () => {
    const repository = fakeRepository({
      getProgramOutline: vi.fn(async () => {
        throw new Error("Could not read the program");
      }),
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await moveBlock(repository, "p1", "b1", 1)).toEqual({ status: "unavailable" });
    expect(repository.setBlockOrder).not.toHaveBeenCalled();
  });

  it("finds the block by id even if the stored order changed since the screen loaded", async () => {
    const reordered = { id: "p1", blocks: [{ id: "b3" }, { id: "b1" }, { id: "b2" }] } as unknown as ProgramOutline;
    const repository = fakeRepository({ getProgramOutline: vi.fn(async () => reordered) });
    expect(await moveBlock(repository, "p1", "b1", 0)).toEqual({ status: "moved" });
    expect(repository.setBlockOrder).toHaveBeenCalledWith("p1", ["b1", "b3", "b2"]);
  });

  it("refuses a move made on a list that no longer matches the stored order", async () => {
    const repository = fakeRepository({ getProgramOutline: vi.fn(async () => outline) });
    expect(await moveBlock(repository, "p1", "b1", 2, ["b2", "b1", "b3"])).toEqual({ status: "stale" });
    expect(repository.setBlockOrder).not.toHaveBeenCalled();
  });

  it("moves when the list the coach saw matches the stored order", async () => {
    const repository = fakeRepository({ getProgramOutline: vi.fn(async () => outline) });
    expect(await moveBlock(repository, "p1", "b1", 2, ["b1", "b2", "b3"])).toEqual({ status: "moved" });
  });

  it("reports a block that is no longer in the program as stale", async () => {
    const repository = fakeRepository({ getProgramOutline: vi.fn(async () => outline) });
    expect(await moveBlock(repository, "p1", "gone", 0)).toEqual({ status: "stale" });
    expect(repository.setBlockOrder).not.toHaveBeenCalled();
  });

  it("refuses a target outside the list", async () => {
    const repository = fakeRepository({ getProgramOutline: vi.fn(async () => outline) });
    expect(await moveBlock(repository, "p1", "b1", 3)).toEqual({ status: "invalid_move" });
    expect(repository.setBlockOrder).not.toHaveBeenCalled();
  });

  it("reports a missing program", async () => {
    expect(await moveBlock(fakeRepository(), "nope", "b1", 1)).toEqual({ status: "not_found" });
  });

  it("reports an order changed by someone else while saving", async () => {
    const repository = fakeRepository({
      getProgramOutline: vi.fn(async () => outline),
      setBlockOrder: vi.fn(async () => ({ status: "stale" }) as WriteOutcome),
    });
    expect(await moveBlock(repository, "p1", "b1", 1)).toEqual({ status: "stale" });
  });
});
