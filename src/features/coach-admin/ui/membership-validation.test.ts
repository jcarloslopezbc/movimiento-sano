import { describe, expect, it } from "vitest";

import { MEMBERSHIP_PAYMENT_TYPES, MEMBERSHIP_PERIODS } from "@/features/membership/domain/membership";

import {
  activeFieldName,
  deletePlanMessage,
  membershipTransferResultMessage,
  parsePlanInput,
  parsePriceGrid,
  parseProgramSelection,
  priceFieldName,
} from "./membership-validation";

describe("parsePlanInput", () => {
  it("trims the title and the description and reads the on-sale checkbox", () => {
    expect(parsePlanInput({ title: "  Membresía total ", description: " Todo incluido ", isActive: "on" })).toEqual({
      ok: true,
      value: { title: "Membresía total", description: "Todo incluido", isActive: true },
    });
  });

  it("stores an empty description as null and an unchecked plan as not on sale", () => {
    expect(parsePlanInput({ title: "Plan", description: "  ", isActive: "" })).toEqual({
      ok: true,
      value: { title: "Plan", description: null, isActive: false },
    });
  });

  it("requires a title of at most 120 characters", () => {
    expect(parsePlanInput({ title: " ", description: "", isActive: "" })).toEqual({ ok: false, errors: { title: "Escribe el nombre del plan." } });
    expect(parsePlanInput({ title: "a".repeat(121), description: "", isActive: "" })).toEqual({
      ok: false,
      errors: { title: "Usa máximo 120 caracteres." },
    });
  });

  it("limits the description to 2000 characters", () => {
    expect(parsePlanInput({ title: "Plan", description: "a".repeat(2001), isActive: "" })).toEqual({
      ok: false,
      errors: { description: "Usa máximo 2000 caracteres." },
    });
  });
});

function grid(cells: Record<string, string>): Record<string, string> {
  return cells;
}

describe("parsePriceGrid", () => {
  it("returns one entry per period and payment type: prices to save and cells to clear", () => {
    const result = parsePriceGrid(
      grid({
        [priceFieldName("monthly", "card")]: "990",
        [activeFieldName("monthly", "card")]: "on",
        [priceFieldName("annual", "transfer")]: " 9990.50 ",
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.prices).toEqual([
      { period: "monthly", paymentType: "card", priceMxn: 990, isActive: true },
      { period: "annual", paymentType: "transfer", priceMxn: 9990.5, isActive: false },
    ]);
    expect(result.value.cleared).toHaveLength(MEMBERSHIP_PERIODS.length * MEMBERSHIP_PAYMENT_TYPES.length - 2);
    expect(result.value.cleared).toContainEqual({ period: "bimonthly", paymentType: "card_recurring" });
  });

  it("treats an empty price as no price, even when its switch is on", () => {
    const result = parsePriceGrid(grid({ [priceFieldName("monthly", "card")]: "  ", [activeFieldName("monthly", "card")]: "on" }));
    expect(result).toMatchObject({ ok: true, value: { prices: [] } });
  });

  it("rejects a price under 10 pesos, with the cell it belongs to", () => {
    expect(parsePriceGrid(grid({ [priceFieldName("monthly", "card")]: "9.99" }))).toEqual({
      ok: false,
      errors: { [priceFieldName("monthly", "card")]: "El precio mínimo es de $10 MXN." },
    });
  });

  it("rejects more than two decimals, text and a comma", () => {
    for (const value of ["10.999", "diez", "1,000", "-50"]) {
      expect(parsePriceGrid(grid({ [priceFieldName("annual", "card_recurring")]: value }))).toEqual({
        ok: false,
        errors: { [priceFieldName("annual", "card_recurring")]: "Usa un precio en pesos con máximo dos decimales (por ejemplo 990 o 990.50)." },
      });
    }
  });

  it("rejects a price above the database limit", () => {
    expect(parsePriceGrid(grid({ [priceFieldName("annual", "card")]: "100000" }))).toEqual({
      ok: false,
      errors: { [priceFieldName("annual", "card")]: "El precio máximo es de $99,999.99 MXN." },
    });
  });

  it("reports every invalid cell at once", () => {
    const result = parsePriceGrid(grid({ [priceFieldName("monthly", "card")]: "1", [priceFieldName("monthly", "transfer")]: "x" }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors)).toHaveLength(2);
  });
});

describe("parseProgramSelection", () => {
  const A = "11111111-1111-4111-8111-111111111111";
  const B = "22222222-2222-4222-8222-222222222222";

  it("keeps each program once and drops what is not an id", () => {
    expect(parseProgramSelection([A, B, A, "nope", ""])).toEqual([A, B]);
  });

  it("allows a plan with no programs", () => {
    expect(parseProgramSelection([])).toEqual([]);
  });
});

describe("deletePlanMessage", () => {
  it("explains that a plan with memberships stays", () => {
    expect(deletePlanMessage("23503")).toBe("No se puede borrar: hay membresías de este plan. Mejor quítalo de la venta.");
  });

  it("falls back to a generic message", () => {
    expect(deletePlanMessage(undefined)).toBe("No pudimos borrar. Intenta de nuevo en un momento.");
  });
});

describe("membershipTransferResultMessage", () => {
  it("confirms a received transfer and says when it was already rejected", () => {
    expect(membershipTransferResultMessage("confirm", { status: "paid" })).toEqual({ status: "saved", message: "Transferencia confirmada: ya tiene su membresía." });
    expect(membershipTransferResultMessage("confirm", { status: "failed" })).toMatchObject({ status: "error" });
  });

  it("rejects a pending transfer and refuses one already paid", () => {
    expect(membershipTransferResultMessage("reject", { status: "failed" })).toEqual({ status: "saved", message: "Transferencia rechazada." });
    expect(membershipTransferResultMessage("reject", { status: "paid" })).toMatchObject({ status: "error" });
  });

  it("maps the database errors", () => {
    expect(membershipTransferResultMessage("confirm", null, "42501")).toMatchObject({ message: "Solo el equipo puede revisar transferencias." });
    expect(membershipTransferResultMessage("confirm", null, "P0002")).toMatchObject({ message: "Ya no existe ese pago de transferencia. Recarga la página." });
  });
});
