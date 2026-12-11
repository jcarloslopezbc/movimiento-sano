import { describe, expect, it } from "vitest";

import { parseLibraryCategoryInput, parseLibraryItemInput } from "./library";

const A = "eb1c4f77-0cda-46be-b47d-1118ad7c2ffe";
const B = "0b5f1a2e-7c3d-4a8e-9f10-2d4c6e8a0b12";

describe("parseLibraryCategoryInput", () => {
  it("trims the name", () => {
    expect(parseLibraryCategoryInput({ name: "  Movilidad articular " })).toEqual({ ok: true, value: { name: "Movilidad articular" } });
  });

  it("requires a name", () => {
    expect(parseLibraryCategoryInput({ name: "   " })).toEqual({ ok: false, errors: { name: "required" } });
  });
});

describe("parseLibraryItemInput", () => {
  it("reads the categories, an optional level, comma lists and the when-to-use text", () => {
    expect(
      parseLibraryItemInput({
        categoryIds: [A, B],
        level: "",
        bodyZones: " cadera, Rodilla,, rodilla ",
        conditions: "lumbalgia\nfascitis plantar",
        whenToUseMd: "  Cuando duela la espalda baja. ",
      }),
    ).toEqual({
      ok: true,
      value: {
        categoryIds: [A, B],
        level: null,
        bodyZones: ["cadera", "Rodilla"],
        conditions: ["lumbalgia", "fascitis plantar"],
        whenToUseMd: "Cuando duela la espalda baja.",
      },
    });
  });

  it("keeps a chosen level", () => {
    const result = parseLibraryItemInput({ categoryIds: [A], level: "advanced" });
    expect(result).toEqual({
      ok: true,
      value: { categoryIds: [A], level: "advanced", bodyZones: [], conditions: [], whenToUseMd: null },
    });
  });

  it("requires at least one category and refuses values that are not ids or not in the lists", () => {
    expect(parseLibraryItemInput({})).toEqual({ ok: false, errors: { categoryIds: "required" } });
    expect(parseLibraryItemInput({ categoryIds: [" ", ""] })).toEqual({ ok: false, errors: { categoryIds: "required" } });
    expect(parseLibraryItemInput({ categoryIds: ["yoga"], level: "expert" })).toEqual({
      ok: false,
      errors: { categoryIds: "invalid", level: "invalid" },
    });
  });

  it("drops repeated categories", () => {
    expect(parseLibraryItemInput({ categoryIds: [A, B, ` ${B} `] })).toMatchObject({
      ok: true,
      value: { categoryIds: [A, B] },
    });
  });
});
