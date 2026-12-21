import { describe, expect, it, vi } from "vitest";

import type { WorkoutTemplate } from "../domain/routine";
import {
  deleteBlockMapping,
  deleteDay,
  deleteTemplate,
  saveBlockMapping,
  saveDay,
  saveTemplate,
} from "./edit-routine";
import { fakeRepository } from "./fake-repository.test-support";
import type { WriteOutcome } from "./ports";

const template: WorkoutTemplate = {
  id: "t1",
  programId: "p1",
  environment: "gym",
  isPublished: true,
  level: "basic",
  title: "Gym",
  coverWeeks: 8,
  progressionMd: null,
  days: [{ id: "d1", templateId: "t1", weekFrom: 5, weekTo: 8, dayIndex: 1, title: "Inferior", videoId: null, video: null }],
  blocks: [{ id: "m1", templateId: "t1", blockId: "b2", weekOffset: 4 }],
};

const withTemplate = (overrides = {}) => fakeRepository({ getTemplate: vi.fn(async () => template), ...overrides });

describe("saveTemplate", () => {
  const raw = { environment: "gym", level: "basic", title: "Gym", coverWeeks: "8" };

  it("creates a routine under its program", async () => {
    const repository = fakeRepository();
    expect(await saveTemplate(repository, "p1", raw)).toEqual({ status: "saved", id: "new-id" });
    expect(repository.saveTemplate).toHaveBeenCalledWith(
      "p1",
      { environment: "gym", level: "basic", title: "Gym", coverWeeks: 8, progressionMd: null },
      undefined,
    );
  });

  it("refuses to shorten a routine below the weeks its days and blocks use", async () => {
    const repository = withTemplate();
    expect(await saveTemplate(repository, "p1", { ...raw, coverWeeks: "7" }, "t1")).toEqual({
      status: "invalid",
      errors: { coverWeeks: "out_of_range" },
    });
    expect(repository.saveTemplate).not.toHaveBeenCalled();
  });

  it("does not edit a routine through another program's page", async () => {
    const repository = withTemplate();
    expect(await saveTemplate(repository, "p2", raw, "t1")).toEqual({ status: "not_found" });
    expect(repository.saveTemplate).not.toHaveBeenCalled();
  });

  it("refuses to shorten a routine when storage finds rows beyond the new length", async () => {
    const repository = withTemplate({
      saveTemplate: vi.fn(async () => ({ status: "outside_routine" }) as WriteOutcome<string>),
    });
    expect(await saveTemplate(repository, "p1", raw, "t1")).toEqual({
      status: "invalid",
      errors: { coverWeeks: "out_of_range" },
    });
  });

  it("reports a routine deleted meanwhile", async () => {
    expect(await saveTemplate(fakeRepository(), "p1", raw, "gone")).toEqual({ status: "not_found" });
  });

  it("returns field errors", async () => {
    expect(await saveTemplate(fakeRepository(), "p1", { ...raw, environment: "" })).toEqual({
      status: "invalid",
      errors: { environment: "required" },
    });
  });
});

describe("saveDay", () => {
  it("saves a day inside the routine's weeks", async () => {
    const repository = withTemplate();
    const raw = { weekFrom: "1", weekTo: "4", dayIndex: "2", title: "Superior" };
    expect(await saveDay(repository, "t1", raw)).toEqual({ status: "saved", id: "new-id" });
    expect(repository.saveDay).toHaveBeenCalledWith("t1", { weekFrom: 1, weekTo: 4, dayIndex: 2, title: "Superior" }, undefined);
  });

  it("refuses weeks beyond the routine", async () => {
    const raw = { weekFrom: "5", weekTo: "9", dayIndex: "1", title: "X" };
    expect(await saveDay(withTemplate(), "t1", raw)).toEqual({ status: "invalid", errors: { weekTo: "out_of_range" } });
  });

  it("refuses a day that storage finds beyond a routine shortened meanwhile", async () => {
    const repository = withTemplate({
      saveDay: vi.fn(async () => ({ status: "outside_routine" }) as WriteOutcome<string>),
    });
    const raw = { weekFrom: "5", weekTo: "8", dayIndex: "1", title: "X" };
    expect(await saveDay(repository, "t1", raw)).toEqual({ status: "invalid", errors: { weekTo: "out_of_range" } });
  });

  it("reports a missing routine", async () => {
    const raw = { weekFrom: "1", weekTo: "1", dayIndex: "1", title: "X" };
    expect(await saveDay(fakeRepository(), "gone", raw)).toEqual({ status: "not_found" });
  });
});

describe("saveBlockMapping", () => {
  it("maps a block to routine weeks", async () => {
    const repository = withTemplate();
    expect(await saveBlockMapping(repository, "t1", { blockId: "b1", weekOffset: "0" })).toEqual({
      status: "saved",
      id: "new-id",
    });
    expect(repository.saveBlockMapping).toHaveBeenCalledWith("t1", { blockId: "b1", weekOffset: 0 }, undefined);
  });

  it("reports a block already mapped to this routine", async () => {
    const repository = withTemplate({
      saveBlockMapping: vi.fn(async () => ({ status: "conflict" }) as WriteOutcome<string>),
    });
    expect(await saveBlockMapping(repository, "t1", { blockId: "b2", weekOffset: "0" })).toEqual({
      status: "block_taken",
    });
  });

  it("does not map a block onto a 2-week routine", async () => {
    const repository = fakeRepository({
      getTemplate: vi.fn(async () => ({ ...template, coverWeeks: 2, days: [], blocks: [] })),
    });
    expect(await saveBlockMapping(repository, "t1", { blockId: "b1", weekOffset: "0" })).toEqual({
      status: "invalid",
      errors: { weekOffset: "out_of_range" },
    });
    expect(repository.saveBlockMapping).not.toHaveBeenCalled();
  });

  it("refuses a mapping that storage finds beyond a routine shortened meanwhile", async () => {
    const repository = withTemplate({
      saveBlockMapping: vi.fn(async () => ({ status: "outside_routine" }) as WriteOutcome<string>),
    });
    expect(await saveBlockMapping(repository, "t1", { blockId: "b1", weekOffset: "4" })).toEqual({
      status: "invalid",
      errors: { weekOffset: "out_of_range" },
    });
  });

  // odd/tasks/e24-block-length.md S3: an 8-week program maps a block to 8 routine weeks.
  it("maps an 8-week block only where its 8 weeks fit the routine", async () => {
    const outline = { id: "p1", weeksPerBlock: 8, blocks: [] } as never;
    const eight = withTemplate({ getProgramOutline: vi.fn(async () => outline) });
    expect(await saveBlockMapping(eight, "t1", { blockId: "b1", weekOffset: "0" })).toEqual({ status: "saved", id: "new-id" });
    expect(await saveBlockMapping(eight, "t1", { blockId: "b1", weekOffset: "1" })).toEqual({ status: "invalid", errors: { weekOffset: "out_of_range" } });
  });

  it("refuses to shorten a routine below an 8-week block mapped at offset 8", async () => {
    const outline = { id: "p1", weeksPerBlock: 8, blocks: [] } as never;
    const repository = fakeRepository({
      getProgramOutline: vi.fn(async () => outline),
      getTemplate: vi.fn(async () => ({ ...template, coverWeeks: 16, days: [], blocks: [{ id: "m1", templateId: "t1", blockId: "b2", weekOffset: 8 }] })),
    });
    const raw = { environment: "gym", level: "basic", title: "Gym", coverWeeks: "12" };
    expect(await saveTemplate(repository, "p1", raw, "t1")).toEqual({ status: "invalid", errors: { coverWeeks: "out_of_range" } });
  });

  it("refuses an offset beyond the routine", async () => {
    expect(await saveBlockMapping(withTemplate(), "t1", { blockId: "b1", weekOffset: "5" })).toEqual({
      status: "invalid",
      errors: { weekOffset: "out_of_range" },
    });
  });
});

describe("deletes", () => {
  it("deletes routines, days and mappings", async () => {
    const repository = fakeRepository();
    expect(await deleteTemplate(repository, "t1")).toEqual({ status: "deleted" });
    expect(await deleteDay(repository, "d1")).toEqual({ status: "deleted" });
    expect(await deleteBlockMapping(repository, "m1")).toEqual({ status: "deleted" });
  });

  it("reports rows deleted meanwhile", async () => {
    const repository = fakeRepository({ deleteDay: vi.fn(async () => ({ status: "not_found" }) as WriteOutcome) });
    expect(await deleteDay(repository, "d1")).toEqual({ status: "not_found" });
  });
});
