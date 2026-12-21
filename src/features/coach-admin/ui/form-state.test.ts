import { describe, expect, it } from "vitest";

import { fieldErrorMessage, toFormState } from "./form-state";

describe("fieldErrorMessage", () => {
  it.each([
    ["title", "required", "Este campo es obligatorio."],
    ["slug", "invalid", "Usa minúsculas, números y guiones (por ejemplo guia-anual)."],
    ["durationWeeks", "out_of_range", "Debe ser al menos 1."],
    ["description", "out_of_range", "Máximo 4000 caracteres."],
    ["accessFrom", "invalid", "Usa una fecha real con el formato AAAA-MM-DD (por ejemplo 2027-01-15)."],
    ["accessMode", "invalid", "Elige cómo dura el acceso."],
    ["blockPosition", "out_of_range", "Elige un número de 1 en adelante."],
    ["weekPosition", "out_of_range", "Elige un número del 1 al número de semanas del bloque."],
    ["rpeMin", "invalid", "Usa un número con máximo un decimal (por ejemplo 6.5)."],
    ["rpeMin", "out_of_range", "Debe estar entre 1 y 10."],
    ["rpeMax", "out_of_range", "Debe estar entre 1 y 10 y no ser menor que el RPE mínimo."],
    ["rirTarget", "out_of_range", "Debe estar entre 0 y 10."],
    ["rirTarget", "invalid", "Usa un número entero."],
    ["fatigueGate", "out_of_range", "Debe estar entre 1 y 10."],
    ["fatigueGate", "invalid", "Usa un número entero."],
    ["monthsPerPeriod", "out_of_range", "Elige de 1 a 12 bloques."],
    ["periods", "out_of_range", "Elige menos periodos de los que tiene el programa, o déjalo vacío para todo el programa."],
    ["priceMxn", "invalid", "Usa un precio en pesos con máximo dos decimales (por ejemplo 990 o 990.50)."],
    ["accessMonths", "out_of_range", "Debe estar entre 1 y 60 meses."],
    ["categoryIds", "required", "Elige al menos una categoría."],
    ["categoryIds", "invalid", "Revisa las categorías elegidas."],
  ] as const)("explains %s %s", (field, problem, message) => {
    expect(fieldErrorMessage(field, problem)).toBe(message);
  });
});

describe("toFormState", () => {
  const values = { title: "  " };

  it("keeps what was typed and explains each invalid field", () => {
    expect(
      toFormState({ status: "invalid", errors: { title: "required", position: "out_of_range" } }, values, "block"),
    ).toEqual({
      status: "error",
      message: "Revisa los campos marcados.",
      fieldErrors: { title: "Este campo es obligatorio.", position: "Elige un número de 1 en adelante." },
      values,
    });
  });

  it.each([
    ["slug_taken", "Ya existe un programa con ese identificador.", { slug: "Ya existe un programa con ese identificador." }],
    ["position_taken", "Ese número ya está ocupado en este programa.", { position: "Ese número ya está ocupado en este programa." }],
    ["name_taken", "Ya existe una categoría con ese nombre.", { name: "Ya existe una categoría con ese nombre." }],
  ] as const)("points %s at its field", (status, message, fieldErrors) => {
    expect(toFormState({ status }, values, "block")).toEqual({ status: "error", message, fieldErrors, values });
  });

  it.each([
    ["forbidden", "Solo el equipo puede editar el contenido."],
    ["not_found", "Ya no existe: alguien más lo borró. Recarga la página."],
    ["unavailable", "No pudimos guardar. Intenta de nuevo en un momento."],
  ] as const)("explains %s", (status, message) => {
    expect(toFormState({ status }, values, "program")).toEqual({ status: "error", message, values });
  });

  it("names the week position range for weeks", () => {
    expect(toFormState({ status: "invalid", errors: { position: "out_of_range" } }, {}, "week").fieldErrors).toEqual({
      position: "Elige un número del 1 al número de semanas del bloque.",
    });
  });

  it("reports a save", () => {
    expect(toFormState({ status: "saved", id: "x" }, values, "program")).toEqual({ status: "saved", message: "Guardado." });
  });
});

describe("routine messages", () => {
  it.each([
    ["environment", "invalid", "Elige una opción de la lista."],
    ["level", "invalid", "Elige una opción de la lista."],
    ["coverWeeks", "out_of_range", "Debe ser al menos 1 y cubrir las semanas que ya usan sus días y bloques."],
    ["weekFrom", "out_of_range", "Debe estar dentro de las semanas de la rutina."],
    ["weekTo", "out_of_range", "Debe estar dentro de la rutina y no antes de la semana inicial."],
    ["dayIndex", "out_of_range", "Elige un día del 1 al 5."],
    ["weekOffset", "out_of_range", "Las semanas del bloque deben caber en la rutina."],
  ] as const)("explains %s %s", (field, problem, message) => {
    expect(fieldErrorMessage(field, problem)).toBe(message);
  });

  it("points a block already mapped at the block field", () => {
    expect(toFormState({ status: "block_taken" }, {}, "mapping")).toEqual({
      status: "error",
      message: "Ese bloque ya usa esta rutina.",
      fieldErrors: { blockId: "Ese bloque ya usa esta rutina." },
      values: {},
    });
  });

  it("points an offer whose period count is already on sale at the periods field", () => {
    const message = "Ya hay una oferta con esa cantidad de periodos en este programa.";
    expect(toFormState({ status: "periods_taken" }, { periods: "1" }, "offer")).toEqual({
      status: "error",
      message,
      fieldErrors: { periods: message },
      values: { periods: "1" },
    });
  });
});
