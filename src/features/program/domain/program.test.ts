import { describe, expect, it } from "vitest";

import { parseBlockInput, parseProgramInput, parseWeekInput, reorder } from "./program";

describe("parseProgramInput", () => {
  const valid = { slug: " Guia-Anual ", title: " Guía anual ", durationWeeks: "48", monthsPerPeriod: "2", weeksPerBlock: "4" };

  it("normalizes a valid program", () => {
    expect(parseProgramInput({ ...valid, isPublished: "on" })).toEqual({
      ok: true,
      value: { slug: "guia-anual", title: "Guía anual", durationWeeks: 48, isPublished: true, monthsPerPeriod: 2, weeksPerBlock: 4 },
    });
  });

  // odd/tasks/e24-block-length.md S6: a program's blocks last 4 or 8 weeks.
  it("accepts a block length of 8 weeks", () => {
    const parsed = parseProgramInput({ ...valid, weeksPerBlock: "8" });
    expect(parsed.ok && parsed.value.weeksPerBlock).toBe(8);
  });

  it.each([["6"], ["0"], ["12"], ["4.5"], ["x"]])("refuses a block length of %s", (weeksPerBlock) => {
    expect(parseProgramInput({ ...valid, weeksPerBlock }).ok).toBe(false);
  });

  it("requires the block length", () => {
    expect(parseProgramInput({ ...valid, weeksPerBlock: "" })).toEqual({ ok: false, errors: { weeksPerBlock: "required" } });
  });

  // odd/tasks/e25-drop-program-kind.md S1: a program has no kind.
  it("has no kind, and ignores one sent by an old form", () => {
    const parsed = parseProgramInput({ ...valid, kind: "yoga" } as typeof valid);
    expect(parsed.ok).toBe(true);
    expect(parsed.ok && parsed.value).not.toHaveProperty("kind");
  });

  // odd/tasks/e27-strength-launch.md S2: the public description.
  it("trims the description, stores an empty one as null and leaves it alone when the form omits it", () => {
    const parsed = (description: string | undefined) => {
      const result = parseProgramInput({ ...valid, description });
      return result.ok ? result.value.description : "invalid";
    };
    expect(parsed("  Un programa de fuerza.  ")).toBe("Un programa de fuerza.");
    expect(parsed("   ")).toBeNull();
    expect(parsed(undefined)).toBeUndefined();
  });

  it("caps the description at 4000 characters", () => {
    expect(parseProgramInput({ ...valid, description: "a".repeat(4000) }).ok).toBe(true);
    expect(parseProgramInput({ ...valid, description: "a".repeat(4001) })).toEqual({ ok: false, errors: { description: "out_of_range" } });
  });

  // odd/tasks/e27-strength-launch.md S4: the "access from" date of a pre-sale.
  it("reads the access date as a calendar day, stores an empty one as null and leaves it alone when the form omits it", () => {
    const parsed = (accessFrom: string | undefined) => {
      const result = parseProgramInput({ ...valid, accessFrom });
      return result.ok ? result.value.accessFrom : "invalid";
    };
    expect(parsed("2027-01-15")).toBe("2027-01-15");
    expect(parsed(" 2027-01-15 ")).toBe("2027-01-15");
    expect(parsed("   ")).toBeNull();
    expect(parsed(undefined)).toBeUndefined();
  });

  it("rejects an access date that is not a real calendar day", () => {
    for (const bad of ["15/01/2027", "2027-1-5", "2027-02-30", "2027-13-01", "mañana"]) {
      expect(parseProgramInput({ ...valid, accessFrom: bad })).toEqual({ ok: false, errors: { accessFrom: "invalid" } });
    }
  });

  // odd/tasks/e27-strength-launch.md S7: how a program's access works.
  it("reads the access mode, and leaves it alone when the form omits it", () => {
    const parsed = (accessMode: string | undefined) => {
      const result = parseProgramInput({ ...valid, accessMode });
      return result.ok ? result.value.accessMode : "invalid";
    };
    expect(parsed("progress")).toBe("progress");
    expect(parsed("months")).toBe("months");
    expect(parsed(undefined)).toBeUndefined();
    expect(parsed("")).toBeUndefined();
  });

  it("rejects an unknown access mode", () => {
    expect(parseProgramInput({ ...valid, accessMode: "forever" })).toEqual({ ok: false, errors: { accessMode: "invalid" } });
  });

  it("leaves a program unpublished unless asked", () => {
    const parsed = parseProgramInput(valid);
    expect(parsed.ok && parsed.value.isPublished).toBe(false);
  });

  it.each([
    ["slug", { slug: "" }, "required"],
    ["slug", { slug: "guía anual" }, "invalid"],
    ["slug", { slug: "-guia" }, "invalid"],
    ["title", { title: "   " }, "required"],
    ["durationWeeks", { durationWeeks: "0" }, "out_of_range"],
    ["durationWeeks", { durationWeeks: "4.5" }, "invalid"],
    ["durationWeeks", { durationWeeks: "" }, "required"],
    ["durationWeeks", { durationWeeks: "3000000000" }, "out_of_range"],
    ["monthsPerPeriod", { monthsPerPeriod: "0" }, "out_of_range"],
    ["monthsPerPeriod", { monthsPerPeriod: "13" }, "out_of_range"],
    ["monthsPerPeriod", { monthsPerPeriod: "1.5" }, "invalid"],
    ["monthsPerPeriod", { monthsPerPeriod: "" }, "required"],
  ])("rejects %s %o as %s", (field, patch, problem) => {
    expect(parseProgramInput({ ...valid, ...patch })).toEqual({ ok: false, errors: { [field]: problem } });
  });
});

describe("parseBlockInput", () => {
  const valid = { position: "3", title: "Block 3", progressionRule: "weekly_wave" };

  it("keeps optional copy and intensity empty as null", () => {
    expect(parseBlockInput({ ...valid, quote: "  ", rpeMin: "", rirTarget: "", fatigueGate: "" })).toEqual({
      ok: true,
      value: {
        position: 3,
        title: "Block 3",
        quote: null,
        goalMd: null,
        guidelinesMd: null,
        rpeMin: null,
        rpeMax: null,
        rirTarget: null,
        fatigueGate: null,
        progressionRule: "weekly_wave",
      },
    });
  });

  it("keeps the fatigue gate empty as null and accepts 1 to 10", () => {
    expect(parseBlockInput(valid).ok && parseBlockInput(valid)).toMatchObject({ value: { fatigueGate: null } });
    for (const gate of ["1", "8", "10"]) {
      expect(parseBlockInput({ ...valid, fatigueGate: gate })).toMatchObject({ ok: true, value: { fatigueGate: Number(gate) } });
    }
  });

  it("accepts RPE with one decimal and RIR", () => {
    const parsed = parseBlockInput({ ...valid, rpeMin: "6.5", rpeMax: "7", rirTarget: "2", goalMd: " Fuerza " });
    expect(parsed.ok && parsed.value).toMatchObject({ rpeMin: 6.5, rpeMax: 7, rirTarget: 2, goalMd: "Fuerza" });
  });

  it.each([
    ["position", { position: "0" }, "out_of_range"],
    ["title", { title: "" }, "required"],
    ["rpeMin", { rpeMin: "0.5" }, "out_of_range"],
    ["rpeMax", { rpeMax: "10.5" }, "out_of_range"],
    ["rpeMin", { rpeMin: "6.25" }, "invalid"],
    ["rpeMax", { rpeMin: "8", rpeMax: "7" }, "out_of_range"],
    ["rirTarget", { rirTarget: "11" }, "out_of_range"],
    ["fatigueGate", { fatigueGate: "0" }, "out_of_range"],
    ["fatigueGate", { fatigueGate: "11" }, "out_of_range"],
    ["fatigueGate", { fatigueGate: "8.5" }, "invalid"],
    ["progressionRule", { progressionRule: "" }, "required"],
    ["progressionRule", { progressionRule: "random" }, "invalid"],
  ])("rejects %s %o as %s", (field, patch, problem) => {
    expect(parseBlockInput({ ...valid, ...patch })).toEqual({ ok: false, errors: { [field]: problem } });
  });

  it("has no ceiling on the block position", () => {
    expect(parseBlockInput({ ...valid, position: "14" })).toMatchObject({ ok: true, value: { position: 14 } });
  });

  it("accepts the RPE and RIR bounds the database accepts", () => {
    expect(parseBlockInput({ ...valid, rpeMin: "1", rpeMax: "10.0", rirTarget: "0" }).ok).toBe(true);
    expect(parseBlockInput({ ...valid, rpeMin: "6.55" })).toEqual({ ok: false, errors: { rpeMin: "invalid" } });
    expect(parseBlockInput({ ...valid, rirTarget: "1.5" })).toEqual({ ok: false, errors: { rirTarget: "invalid" } });
  });

  it("reports every invalid field at once", () => {
    const parsed = parseBlockInput({ position: "0", title: "", progressionRule: "x" });
    expect(parsed).toEqual({
      ok: false,
      errors: { position: "out_of_range", title: "required", progressionRule: "invalid" },
    });
  });
});

describe("parseWeekInput publishing", () => {
  it("reads the Publicada checkbox, and leaves it out when the form did not send it", () => {
    expect(parseWeekInput({ position: "1", focusMd: "", isPublished: "on" }, 4)).toEqual({ ok: true, value: { position: 1, focusMd: null, isPublished: true } });
    expect(parseWeekInput({ position: "1", focusMd: "", isPublished: "" }, 4)).toEqual({ ok: true, value: { position: 1, focusMd: null, isPublished: false } });
    const left = parseWeekInput({ position: "1", focusMd: "" }, 4);
    expect(left.ok && left.value.isPublished).toBeUndefined();
  });
});

describe("parseWeekInput", () => {
  it("accepts weeks 1-4 of a 4-week program with optional focus", () => {
    expect(parseWeekInput({ position: "4", focusMd: " Consolida " }, 4)).toEqual({
      ok: true,
      value: { position: 4, focusMd: "Consolida" },
    });
  });

  it("rejects week 5 of a 4-week program", () => {
    expect(parseWeekInput({ position: "5" }, 4)).toEqual({ ok: false, errors: { position: "out_of_range" } });
  });

  it("accepts week 8 of an 8-week program and rejects week 9", () => {
    expect(parseWeekInput({ position: "8" }, 8)).toEqual({ ok: true, value: { position: 8, focusMd: null } });
    expect(parseWeekInput({ position: "9" }, 8)).toEqual({ ok: false, errors: { position: "out_of_range" } });
  });
});

describe("reorder", () => {
  it("moves an item and renumbers every position from 1", () => {
    expect(reorder(["a", "b", "c", "d"], 0, 2)).toEqual([
      { id: "b", position: 1 },
      { id: "c", position: 2 },
      { id: "a", position: 3 },
      { id: "d", position: 4 },
    ]);
  });

  it("moves an item up", () => {
    expect(reorder(["a", "b", "c"], 2, 0)?.map((item) => item.id)).toEqual(["c", "a", "b"]);
  });

  it("returns null for a move outside the list", () => {
    expect(reorder(["a", "b"], 0, 2)).toBeNull();
    expect(reorder(["a", "b"], -1, 0)).toBeNull();
  });
});
