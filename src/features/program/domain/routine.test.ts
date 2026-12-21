import { describe, expect, it } from "vitest";

import { parseBlockMappingInput, parseDayInput, parseTemplateInput, pickRoutinePerEnvironment, weeksOfBlock } from "./routine";

describe("parseTemplateInput publishing", () => {
  it("reads the Publicada checkbox, and leaves it out when the form did not send it", () => {
    const base = { environment: "home", level: "", title: "Casa", coverWeeks: "8" };
    const off = parseTemplateInput({ ...base, isPublished: "" });
    const on = parseTemplateInput({ ...base, isPublished: "on" });
    const left = parseTemplateInput(base);
    expect(off.ok && off.value.isPublished).toBe(false);
    expect(on.ok && on.value.isPublished).toBe(true);
    expect(left.ok && left.value.isPublished).toBeUndefined();
  });
});

describe("parseTemplateInput", () => {
  it("accepts a routine", () => {
    expect(parseTemplateInput({ environment: "gym", level: "basic", title: " Gym básico ", coverWeeks: "8" })).toEqual({
      ok: true,
      value: { environment: "gym", level: "basic", title: "Gym básico", coverWeeks: 8, progressionMd: null },
    });
  });

  it("keeps an optional progression text, trimmed", () => {
    expect(
      parseTemplateInput({ environment: "gym", level: "basic", title: "Gym", coverWeeks: "8", progressionMd: " Semanas 1-2: técnica. " }),
    ).toMatchObject({ ok: true, value: { progressionMd: "Semanas 1-2: técnica." } });
  });

  it("reads an empty level as a routine for all levels", () => {
    expect(parseTemplateInput({ environment: "home", level: "", title: "Casa", coverWeeks: "8" })).toMatchObject({ ok: true, value: { level: null } });
    expect(parseTemplateInput({ environment: "home", title: "Casa", coverWeeks: "8" })).toMatchObject({ ok: true, value: { level: null } });
  });

  it.each([
    ["environment", { environment: "park" }, "invalid"],
    ["level", { level: "pro" }, "invalid"],
    ["title", { title: " " }, "required"],
    ["coverWeeks", { coverWeeks: "0" }, "out_of_range"],
    ["coverWeeks", { coverWeeks: "40000" }, "out_of_range"],
  ])("rejects %s %o as %s", (field, patch, problem) => {
    const valid = { environment: "home", level: "advanced", title: "Casa", coverWeeks: "4" };
    expect(parseTemplateInput({ ...valid, ...patch })).toEqual({ ok: false, errors: { [field]: problem } });
  });
});

describe("parseDayInput", () => {
  const valid = { weekFrom: "1", weekTo: "4", dayIndex: "2", title: "Tren inferior" };

  it("accepts a day used in weeks 1-4", () => {
    expect(parseDayInput(valid, 8)).toEqual({
      ok: true,
      value: { weekFrom: 1, weekTo: 4, dayIndex: 2, title: "Tren inferior" },
    });
  });

  it.each([
    ["dayIndex", { dayIndex: "6" }, "out_of_range"],
    ["dayIndex", { dayIndex: "0" }, "out_of_range"],
    ["weekFrom", { weekFrom: "0" }, "out_of_range"],
    ["weekTo", { weekFrom: "5", weekTo: "4" }, "out_of_range"],
    ["weekTo", { weekTo: "9" }, "out_of_range"],
    ["title", { title: "" }, "required"],
  ])("rejects %s %o as %s within an 8-week routine", (field, patch, problem) => {
    expect(parseDayInput({ ...valid, ...patch }, 8)).toEqual({ ok: false, errors: { [field]: problem } });
  });
});

describe("parseBlockMappingInput", () => {
  const block = "00000000-0000-0000-0000-00000000b001";

  it("maps a block to weeks 5-8 of an 8-week routine", () => {
    expect(parseBlockMappingInput({ blockId: block, weekOffset: "4" }, 8, 4)).toEqual({
      ok: true,
      value: { blockId: block, weekOffset: 4 },
    });
  });

  it("refuses an offset whose 4 block weeks fall outside the routine", () => {
    expect(parseBlockMappingInput({ blockId: block, weekOffset: "5" }, 8, 4)).toEqual({
      ok: false,
      errors: { weekOffset: "out_of_range" },
    });
  });

  it("refuses any block on a routine shorter than 4 weeks", () => {
    expect(parseBlockMappingInput({ blockId: block, weekOffset: "0" }, 3, 4)).toEqual({
      ok: false,
      errors: { weekOffset: "out_of_range" },
    });
  });

  // odd/tasks/e24-block-length.md S3: an 8-week routine covers one 8-week block.
  it("maps an 8-week block to a whole 8-week routine and no other offset", () => {
    expect(parseBlockMappingInput({ blockId: block, weekOffset: "0" }, 8, 8)).toEqual({ ok: true, value: { blockId: block, weekOffset: 0 } });
    expect(parseBlockMappingInput({ blockId: block, weekOffset: "1" }, 8, 8)).toEqual({ ok: false, errors: { weekOffset: "out_of_range" } });
    expect(parseBlockMappingInput({ blockId: block, weekOffset: "0" }, 4, 8)).toEqual({ ok: false, errors: { weekOffset: "out_of_range" } });
  });

  it("requires a block", () => {
    expect(parseBlockMappingInput({ blockId: "", weekOffset: "0" }, 8, 4)).toEqual({
      ok: false,
      errors: { blockId: "required" },
    });
  });
});

describe("weeksOfBlock", () => {
  it("names the routine weeks a mapped block uses", () => {
    expect(weeksOfBlock(4, 4)).toEqual({ from: 5, to: 8 });
  });

  it("covers 8 routine weeks for an 8-week block", () => {
    expect(weeksOfBlock(0, 8)).toEqual({ from: 1, to: 8 });
    expect(weeksOfBlock(8, 8)).toEqual({ from: 9, to: 16 });
  });
});

describe("pickRoutinePerEnvironment", () => {
  const routine = (id: string, environment: "gym" | "home", level: "basic" | null) => ({ id, environment, level });

  it("keeps the first routine of each environment, in order", () => {
    expect(pickRoutinePerEnvironment([routine("g1", "gym", "basic"), routine("h1", "home", null), routine("g2", "gym", "basic")]).map((r) => r.id)).toEqual(["g1", "h1"]);
  });

  it("prefers a routine of the student's level over one for all levels, wherever it comes", () => {
    expect(pickRoutinePerEnvironment([routine("all", "gym", null), routine("h1", "home", null), routine("basic", "gym", "basic")]).map((r) => r.id)).toEqual(["h1", "basic"]);
  });
});
