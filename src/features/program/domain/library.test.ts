import { describe, expect, it } from "vitest";

import { parseLibraryItemInput } from "./library";

describe("parseLibraryItemInput", () => {
  it("reads a category, an optional level, comma lists and the when-to-use text", () => {
    expect(
      parseLibraryItemInput({
        category: "therapeutic",
        level: "",
        bodyZones: " cadera, Rodilla,, rodilla ",
        conditions: "lumbalgia\nfascitis plantar",
        whenToUseMd: "  Cuando duela la espalda baja. ",
      }),
    ).toEqual({
      ok: true,
      value: {
        category: "therapeutic",
        level: null,
        bodyZones: ["cadera", "Rodilla"],
        conditions: ["lumbalgia", "fascitis plantar"],
        whenToUseMd: "Cuando duela la espalda baja.",
      },
    });
  });

  it("keeps a chosen level", () => {
    const result = parseLibraryItemInput({ category: "hypopressive", level: "advanced" });
    expect(result).toEqual({
      ok: true,
      value: { category: "hypopressive", level: "advanced", bodyZones: [], conditions: [], whenToUseMd: null },
    });
  });

  it("requires a category and refuses values outside the lists", () => {
    expect(parseLibraryItemInput({ category: "" })).toEqual({ ok: false, errors: { category: "required" } });
    expect(parseLibraryItemInput({ category: "yoga", level: "expert" })).toEqual({
      ok: false,
      errors: { category: "invalid", level: "invalid" },
    });
  });
});
