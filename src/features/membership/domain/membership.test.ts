import { describe, expect, it } from "vitest";

import { isMembershipPaymentType, isMembershipPeriod, MEMBERSHIP_PAYMENT_TYPES, MEMBERSHIP_PERIODS, paymentTypeLabel, periodLabel, periodMonths, renewalLabel } from "./membership";

describe("membership periods", () => {
  it("sells monthly, bimonthly and annual periods of 1, 2 and 12 months, as the database does", () => {
    expect(MEMBERSHIP_PERIODS.map((period) => [period, periodMonths(period), periodLabel(period)])).toEqual([
      ["monthly", 1, "Mensual"],
      ["bimonthly", 2, "Bimestral"],
      ["annual", 12, "Anual"],
    ]);
  });

  it("recognizes only the stored period values", () => {
    expect(isMembershipPeriod("annual")).toBe(true);
    expect(isMembershipPeriod("weekly")).toBe(false);
  });
});

describe("membership payment types", () => {
  it("pays by prepaid card, bank transfer or an auto-renewing card subscription", () => {
    expect(MEMBERSHIP_PAYMENT_TYPES.map((type) => [type, paymentTypeLabel(type)])).toEqual([
      ["card", "Tarjeta (pago único)"],
      ["transfer", "Transferencia"],
      ["card_recurring", "Tarjeta con renovación automática"],
    ]);
  });

  it("recognizes only the stored payment types", () => {
    expect(isMembershipPaymentType("card_recurring")).toBe(true);
    expect(isMembershipPaymentType("cash")).toBe(false);
  });
});

describe("renewalLabel", () => {
  it("says how often a subscription charges", () => {
    expect(MEMBERSHIP_PERIODS.map((period) => renewalLabel(period))).toEqual(["Se renueva cada mes", "Se renueva cada 2 meses", "Se renueva cada año"]);
  });
});
