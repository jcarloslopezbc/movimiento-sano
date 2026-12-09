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
  it("groups the prices by period (monthly first), card before transfer, formatted in MXN", () => {
    const [plan] = presentMembershipPlans([PLAN], { transfersEnabled: true });
    expect(plan).toMatchObject({ id: "plan-1", title: "Membresía Completa", description: "Todos los programas", programTitles: ["Core Sano", "Movilidad"] });
    expect(plan!.periods.map((p) => [p.period, p.label])).toEqual([
      ["monthly", "Mensual"],
      ["annual", "Anual"],
    ]);
    expect(plan!.periods[0]!.options).toEqual([
      { priceId: "p-monthly-card", method: "card", label: "Tarjeta (pago único)", price: "$329.50" },
      { priceId: "p-monthly-transfer", method: "transfer", label: "Transferencia", price: "$299.00" },
    ]);
  });

  it("hides auto-renewing card prices for now", () => {
    const ids = presentMembershipPlans([PLAN], { transfersEnabled: true })[0]!.periods.flatMap((p) => p.options.map((o) => o.priceId));
    expect(ids).not.toContain("p-monthly-recurring");
  });

  it("hides transfer prices while transfers are off, and drops periods and plans left empty", () => {
    const [plan] = presentMembershipPlans([PLAN], { transfersEnabled: false });
    expect(plan!.periods[0]!.options.map((o) => o.method)).toEqual(["card"]);
    const onlyTransfer: MembershipPlanOffer = { ...PLAN, prices: [PLAN.prices[1]!, PLAN.prices[3]!] };
    expect(presentMembershipPlans([onlyTransfer], { transfersEnabled: false })).toEqual([]);
  });
});
