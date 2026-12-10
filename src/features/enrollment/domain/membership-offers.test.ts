import { describe, expect, it } from "vitest";

import { type MembershipPlanOffer, presentMembershipPlans } from "./membership-offers";

const PLAN: MembershipPlanOffer = {
  id: "plan-1",
  title: "Membresía Completa",
  description: "Todos los programas",
  programTitles: ["Core Sano", "Movilidad"],
  prices: [
    { id: "p-annual-card", period: "annual", paymentType: "card", priceMxn: 3000 },
    { id: "p-monthly-transfer", period: "monthly", paymentType: "transfer", priceMxn: 299 },
    { id: "p-monthly-card", period: "monthly", paymentType: "card", priceMxn: 329.5 },
    { id: "p-monthly-recurring", period: "monthly", paymentType: "card_recurring", priceMxn: 279 },
  ],
};

describe("presentMembershipPlans", () => {
  it("groups the prices by period (monthly first), card, transfer, then subscription, formatted in MXN", () => {
    const [plan] = presentMembershipPlans([PLAN], { transfersEnabled: true });
    expect(plan).toMatchObject({ id: "plan-1", title: "Membresía Completa", description: "Todos los programas", programTitles: ["Core Sano", "Movilidad"] });
    expect(plan!.periods.map((p) => [p.period, p.label])).toEqual([
      ["monthly", "Mensual"],
      ["annual", "Anual"],
    ]);
    expect(plan!.periods[0]!.options).toEqual([
      { priceId: "p-monthly-card", method: "card", label: "Tarjeta (pago único)", price: "$329.50" },
      { priceId: "p-monthly-transfer", method: "transfer", label: "Transferencia", price: "$299.00" },
      { priceId: "p-monthly-recurring", method: "card_recurring", label: "Tarjeta con renovación automática", price: "$279.00", renewal: "Se renueva cada mes" },
    ]);
  });

  it("lists the auto-renewing card price as a subscription that says how often it renews, after card and transfer", () => {
    const [plan] = presentMembershipPlans([PLAN], { transfersEnabled: true });
    expect(plan!.periods[0]!.options.map((o) => o.method)).toEqual(["card", "transfer", "card_recurring"]);
    expect(plan!.periods[0]!.options[2]).toMatchObject({ method: "card_recurring", renewal: "Se renueva cada mes" });
    expect(plan!.periods[0]!.options[0]).not.toHaveProperty("renewal");
  });

  it("shows a subscription even while transfers are off, and a plan with only a subscription", () => {
    const onlyRecurring: MembershipPlanOffer = { ...PLAN, prices: [PLAN.prices[3]!] };
    const [plan] = presentMembershipPlans([onlyRecurring], { transfersEnabled: false });
    expect(plan!.periods.map((p) => p.options.map((o) => o.method))).toEqual([["card_recurring"]]);
  });

  it("hides transfer prices while transfers are off, and drops periods and plans left empty", () => {
    const [plan] = presentMembershipPlans([PLAN], { transfersEnabled: false });
    expect(plan!.periods[0]!.options.map((o) => o.method)).toEqual(["card", "card_recurring"]);
    const onlyTransfer: MembershipPlanOffer = { ...PLAN, prices: [PLAN.prices[1]!] };
    expect(presentMembershipPlans([onlyTransfer], { transfersEnabled: false })).toEqual([]);
  });
});
