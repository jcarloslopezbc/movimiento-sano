import { describe, expect, it } from "vitest";

import { type MembershipRecord, presentMemberships } from "./membership-summary";

const TODAY = "2026-12-10";
const base: MembershipRecord = {
  id: "m1",
  planTitle: "Membresía Completa",
  period: "monthly",
  paymentType: "card",
  status: "active",
  startsOn: "2026-12-01",
  endsOn: "2026-12-31",
  autoRenew: false,
  subscriptionId: null,
};
const SUBSCRIPTION: MembershipRecord = { ...base, id: "m2", paymentType: "card_recurring", autoRenew: true, subscriptionId: "sub_1" };

describe("presentMemberships", () => {
  it("shows the plan, its period and payment type, the end date and that it is active", () => {
    expect(presentMemberships([base], TODAY)).toEqual([
      {
        id: "m1",
        title: "Membresía Completa",
        detail: "Mensual · Tarjeta (pago único)",
        endsOn: "Hasta el 31 dic 2026",
        badge: { label: "Activa", tone: "success" },
        autoRenew: null,
      },
    ]);
  });

  it("falls back to a generic title when she cannot read the plan any more", () => {
    expect(presentMemberships([{ ...base, planTitle: null }], TODAY)[0]!.title).toBe("Membresía");
  });

  it("marks an ended, a refunded and a not yet started membership, and lists active ones first, then the latest end", () => {
    const ended = { ...base, id: "ended", endsOn: "2026-12-09" };
    const older = { ...base, id: "older", endsOn: "2026-06-30", startsOn: "2026-06-01" };
    const refunded = { ...base, id: "refunded", status: "refunded" };
    const queued = { ...base, id: "queued", startsOn: "2027-01-01", endsOn: "2027-01-31" };
    const rows = presentMemberships([older, ended, refunded, queued, base], TODAY);
    expect(rows.map((row) => [row.id, row.badge.label, row.badge.tone])).toEqual([
      ["m1", "Activa", "success"],
      ["queued", "Por comenzar", "warning"],
      ["ended", "Terminada", "muted"],
      ["older", "Terminada", "muted"],
      ["refunded", "Reembolsada", "muted"],
    ]);
  });

  it("offers the auto-renew switch only on an active subscription, and says she keeps access until the end date", () => {
    const [on] = presentMemberships([SUBSCRIPTION], TODAY);
    expect(on!.autoRenew).toEqual({
      on: true,
      action: "Desactivar renovación automática",
      note: "Se renueva automáticamente al terminar tu periodo. Si la desactivas, conservas tu acceso hasta el 31 dic 2026.",
    });
    const [off] = presentMemberships([{ ...SUBSCRIPTION, autoRenew: false }], TODAY);
    expect(off!.autoRenew).toEqual({
      on: false,
      action: "Activar renovación automática",
      note: "No se renovará. Conservas tu acceso hasta el 31 dic 2026 y después termina.",
    });
  });

  it("offers no switch on a prepaid membership, an ended or refunded subscription, or one without its Stripe id", () => {
    const cases = [
      { ...SUBSCRIPTION, paymentType: "transfer" as const },
      { ...SUBSCRIPTION, endsOn: "2026-12-09" },
      { ...SUBSCRIPTION, status: "refunded" },
      { ...SUBSCRIPTION, subscriptionId: null },
    ];
    for (const record of cases) expect(presentMemberships([record], TODAY)[0]!.autoRenew).toBeNull();
  });
});
