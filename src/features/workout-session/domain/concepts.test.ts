import { describe, expect, it } from "vitest";

import { CONCEPTS, showsConcepts } from "./concepts";

// odd/tasks/e14-wix-parity.md S5: "CONCEPTOS BÁSICOS" of the coach's gym PDF.
describe("concepts", () => {
  it("explains RIR, RPE and tempo with the coach's examples", () => {
    expect(CONCEPTS.map((concept) => concept.term)).toEqual(["RIR", "RPE", "Tempo"]);
    expect(CONCEPTS[0]!.examples).toContain("RIR 0: no te guardas ninguna repetición, vas al fallo. ¡Máximo esfuerzo!");
    expect(CONCEPTS[1]!.text).toContain("0 es reposo y 10 un esfuerzo máximo, equivalente a RIR 0");
    expect(CONCEPTS[2]!.examples).toEqual(["Bajas en 3 segundos.", "Pausa de 1 segundo abajo.", "Subes en 2 segundos.", "Sin pausa arriba: empiezas la siguiente repetición."]);
  });

  it("shows the help on a day with exercises: every set asks for the RPE", () => {
    expect(showsConcepts([])).toBe(false);
    expect(showsConcepts([{ intensityType: null, tempo: null }])).toBe(true);
  });
});
