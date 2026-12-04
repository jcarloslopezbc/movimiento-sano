import { describe, expect, it } from "vitest";

import { parseTransferSettings, transferResultMessage } from "./payment-validation";

const FULL = { transferEnabled: "on", clabe: "012180001234567891", bank: "BBVA", recipient: "Movimiento Sano" };

describe("parseTransferSettings", () => {
  it("accepts complete details and trims them", () => {
    expect(parseTransferSettings({ ...FULL, bank: "  BBVA ", recipient: " Movimiento Sano " })).toEqual({
      ok: true,
      value: { transferEnabled: true, clabe: "012180001234567891", bank: "BBVA", recipient: "Movimiento Sano" },
    });
  });

  it("accepts a CLABE typed with spaces or hyphens", () => {
    const result = parseTransferSettings({ ...FULL, clabe: "0121 8000-1234 567891" });
    expect(result).toMatchObject({ ok: true, value: { clabe: "012180001234567891" } });
  });

  it("rejects a CLABE that is not 18 digits", () => {
    for (const clabe of ["123", "01218000123456789a", "0121800012345678911"]) {
      expect(parseTransferSettings({ ...FULL, clabe })).toEqual({
        ok: false,
        errors: { clabe: "La CLABE tiene 18 dígitos." },
      });
    }
  });

  it("requires CLABE, bank and recipient to enable transfers", () => {
    const result = parseTransferSettings({ transferEnabled: "on", clabe: "", bank: " ", recipient: "" });
    expect(result).toEqual({
      ok: false,
      errors: {
        clabe: "Escríbela para activar las transferencias.",
        bank: "Escríbelo para activar las transferencias.",
        recipient: "Escríbelo para activar las transferencias.",
      },
    });
  });

  it("saves partial details while transfers stay off, empty fields as null", () => {
    expect(parseTransferSettings({ transferEnabled: "", clabe: "", bank: "BBVA", recipient: "" })).toEqual({
      ok: true,
      value: { transferEnabled: false, clabe: null, bank: "BBVA", recipient: null },
    });
  });

  it("still validates a typed CLABE while transfers are off", () => {
    expect(parseTransferSettings({ ...FULL, transferEnabled: "", clabe: "12" })).toMatchObject({ ok: false });
  });
});

describe("transferResultMessage", () => {
  it("says what happened when staff confirm", () => {
    expect(transferResultMessage("confirm", { status: "paid" })).toEqual({ status: "saved", message: "Transferencia confirmada: ya tiene acceso." });
    expect(transferResultMessage("confirm", { status: "unfulfilled" })).toMatchObject({ status: "error", message: expect.stringContaining("reembolsa") });
    expect(transferResultMessage("confirm", { status: "failed" })).toMatchObject({ status: "error", message: expect.stringContaining("rechazada") });
  });

  it("says what happened when staff reject", () => {
    expect(transferResultMessage("reject", { status: "failed" })).toEqual({ status: "saved", message: "Transferencia rechazada." });
    expect(transferResultMessage("reject", { status: "paid" })).toMatchObject({ status: "error", message: expect.stringContaining("confirmada") });
    expect(transferResultMessage("reject", { status: "unfulfilled" })).toMatchObject({ status: "error" });
  });

  it("maps database refusals", () => {
    expect(transferResultMessage("confirm", null, "42501")).toMatchObject({ status: "error", message: expect.stringContaining("equipo") });
    expect(transferResultMessage("confirm", null, "P0002")).toMatchObject({ status: "error", message: expect.stringContaining("Ya no existe") });
    expect(transferResultMessage("reject", null, "XX000")).toMatchObject({ status: "error", message: expect.stringContaining("Intenta de nuevo") });
  });
});
