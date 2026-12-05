import { describe, expect, it } from "vitest";

import { alertSettingsMessages, reviewResultMessage } from "./alert-validation";

describe("reviewResultMessage", () => {
  it("is a saved state for ok, with the text of the action", () => {
    expect(reviewResultMessage("acknowledge", { status: "ok" })).toEqual({ status: "saved", message: "Alerta marcada como revisada." });
    expect(reviewResultMessage("resolve", { status: "ok" })).toEqual({ status: "saved", message: "Alerta resuelta." });
  });

  it("explains every refusal", () => {
    expect(reviewResultMessage("resolve", { status: "note_required" })).toMatchObject({ status: "error", message: "Escribe una nota para resolver la alerta.", fieldErrors: { note: "Escribe una nota para resolver la alerta." } });
    expect(reviewResultMessage("resolve", { status: "note_too_long" }).message).toBe("La nota admite hasta 2000 caracteres.");
    expect(reviewResultMessage("acknowledge", { status: "already_resolved" }).message).toBe("Esa alerta ya estaba resuelta.");
    expect(reviewResultMessage("acknowledge", { status: "not_found" }).message).toBe("No encontramos esa alerta. Recarga la página.");
    expect(reviewResultMessage("acknowledge", { status: "forbidden" }).message).toBe("Solo el equipo puede revisar alertas.");
    for (const status of ["note_required", "note_too_long", "already_resolved", "not_found", "forbidden"] as const) {
      expect(reviewResultMessage("resolve", { status }).status).toBe("error");
    }
  });
});

describe("alertSettingsMessages", () => {
  it("names the range of each field that is out of range", () => {
    expect(alertSettingsMessages({ fatigueThreshold: "out_of_range", fatigueWeeks: "out_of_range", inactiveDays: "out_of_range" })).toEqual({
      fatigueThreshold: "Elige de 1 a 10.",
      fatigueWeeks: "Elige de 1 a 12.",
      inactiveDays: "Elige de 1 a 365.",
    });
  });
  it("asks for a whole number when the text is not one", () => {
    expect(alertSettingsMessages({ inactiveDays: "invalid" })).toEqual({ inactiveDays: "Usa un número entero." });
  });
});
