import { describe, expect, it } from "vitest";

import { toPaymentRow, type PaymentRecord } from "./payment-history";

const BASE: PaymentRecord = {
  id: "p1",
  provider: "transfer",
  reference: "MS-1A2B3C4D",
  amountMxn: 5990,
  status: "paid",
  createdAt: "2026-10-15T18:00:00Z",
  programTitle: "Guía Anual",
  offerTitle: "Bloques 1 a 3",
  enrollmentStatus: "active",
};

describe("toPaymentRow", () => {
  it("describes a transfer: SPEI, date, reference, MXN amount and the program and offer", () => {
    const row = toPaymentRow(BASE);
    expect(row.title).toBe("Guía Anual · Bloques 1 a 3");
    expect(row.detail).toBe("SPEI · 15 oct 2026");
    expect(row.reference).toBe("Ref. MS-1A2B3C4D");
    expect(row.amount).toBe("$5,990");
  });

  it("describes a card payment without a reference", () => {
    const row = toPaymentRow({ ...BASE, provider: "stripe", reference: "cs_test_123" });
    expect(row.detail).toBe("Tarjeta · 15 oct 2026");
    expect(row.reference).toBeNull();
  });

  it("keeps the cents when there are any and falls back without titles", () => {
    const row = toPaymentRow({ ...BASE, amountMxn: 1499.5, programTitle: null, offerTitle: null });
    expect(row.amount).toBe("$1,499.50");
    expect(row.title).toBe("Programa");
  });

  it("badges a paid payment with an active enrollment as Activa", () => {
    expect(toPaymentRow(BASE).badge).toEqual({ label: "Activa", tone: "success" });
  });

  it("uses the enrollment state of a paid payment whose access is not active", () => {
    expect(toPaymentRow({ ...BASE, enrollmentStatus: "expired" }).badge.label).toBe("Vencida");
    expect(toPaymentRow({ ...BASE, enrollmentStatus: "paused" }).badge.label).toBe("En pausa");
    expect(toPaymentRow({ ...BASE, enrollmentStatus: "refunded" }).badge.label).toBe("Reembolsada");
  });

  it("labels the payment states that never opened access", () => {
    expect(toPaymentRow({ ...BASE, status: "pending", enrollmentStatus: null }).badge.label).toBe("Pendiente");
    expect(toPaymentRow({ ...BASE, status: "failed", enrollmentStatus: null }).badge.label).toBe("Rechazado");
    expect(toPaymentRow({ ...BASE, status: "unfulfilled", enrollmentStatus: null }).badge.label).toBe("Por reembolsar");
  });
});
