import { describe, expect, it } from "vitest";

import { parseExerciseInput } from "./exercise";

describe("parseExerciseInput", () => {
  it("trims the name and cues and reads empty cues as none", () => {
    expect(parseExerciseInput({ name: "  Sentadilla goblet ", cuesMd: "  ", muscleGroups: "", equipment: "" })).toEqual({
      ok: true,
      value: { name: "Sentadilla goblet", cuesMd: null, muscleGroups: [], equipment: [] },
    });
  });

  it("requires a name", () => {
    expect(parseExerciseInput({ name: "   " })).toEqual({ ok: false, errors: { name: "required" } });
  });

  it("reads comma-separated lists, dropping empty entries and repeats that differ only in case", () => {
    const result = parseExerciseInput({
      name: "Peso muerto rumano",
      muscleGroups: " isquios, glúteos,, Isquios ,espalda baja ",
      equipment: "barra, Mancuernas\nmancuernas",
    });
    expect(result).toEqual({
      ok: true,
      value: {
        name: "Peso muerto rumano",
        cuesMd: null,
        muscleGroups: ["isquios", "glúteos", "espalda baja"],
        equipment: ["barra", "Mancuernas"],
      },
    });
  });
});
