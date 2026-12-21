import { describe, expect, it } from "vitest";

import { parseOfferInput, periodCount, periodOfBlock, periodsOfBlocks } from "./sale";

describe("periods", () => {
  it("splits the real block count into periods of N months, the last one shorter when N does not divide it", () => {
    expect(periodCount(2, 12)).toBe(6);
    expect(periodCount(3, 12)).toBe(4);
    expect(periodCount(5, 12)).toBe(3);
    expect(periodCount(12, 12)).toBe(1);
    expect(periodCount(2, 14)).toBe(7);
    expect(periodCount(2, 2)).toBe(1);
    expect([1, 2, 3, 4, 11, 12].map((block) => periodOfBlock(block, 2))).toEqual([1, 1, 2, 2, 6, 6]);
    expect(periodOfBlock(11, 5)).toBe(3);
  });

  it("names the periods a routine's blocks fall in, once each and in order", () => {
    expect(periodsOfBlocks([4, 3], 2)).toEqual([2]);
    expect(periodsOfBlocks([2, 3], 2)).toEqual([1, 2]);
    expect(periodsOfBlocks([], 2)).toEqual([]);
  });
});

describe("parseOfferInput", () => {
  it("reads an offer of N periods, or of the whole program when periods is empty", () => {
    expect(parseOfferInput({ title: " Bimestre ", periods: "1", priceMxn: "990", accessMonths: "6", isActive: "on" })).toEqual({
      ok: true,
      value: { title: "Bimestre", periods: 1, priceMxn: 990, accessMonths: 6, isActive: true },
    });
    expect(parseOfferInput({ title: "Año", periods: "", priceMxn: "4490.50", accessMonths: "15" })).toEqual({
      ok: true,
      value: { title: "Año", periods: null, priceMxn: 4490.5, accessMonths: 15, isActive: false },
    });
  });

  it("reports every field problem at once", () => {
    expect(parseOfferInput({ title: " ", periods: "0", priceMxn: "-1", accessMonths: "61" })).toEqual({
      ok: false,
      errors: { title: "required", periods: "out_of_range", priceMxn: "invalid", accessMonths: "out_of_range" },
    });
    expect(parseOfferInput({ title: "X", periods: "1.5", priceMxn: "9.999", accessMonths: "" })).toEqual({
      ok: false,
      errors: { periods: "invalid", priceMxn: "invalid", accessMonths: "required" },
    });
    expect(parseOfferInput({ title: "X", periods: "13", priceMxn: "100000000", accessMonths: "1" })).toEqual({
      ok: false,
      errors: { priceMxn: "out_of_range" },
    });
  });

  // odd/tasks/e27-strength-launch.md S5: launch price and its last day.
  describe("launch price", () => {
    const base = { title: "Bloque", periods: "1", priceMxn: "998", accessMonths: "3" };
    const parsed = (extra: Record<string, string | undefined>) => {
      const result = parseOfferInput({ ...base, ...extra });
      return result.ok ? { promoPriceMxn: result.value.promoPriceMxn, promoUntil: result.value.promoUntil } : result.errors;
    };

    it("reads a promo price with its last day, clears both when empty and leaves both alone when the form omits them", () => {
      expect(parsed({ promoPriceMxn: " 899 ", promoUntil: " 2026-12-31 " })).toEqual({ promoPriceMxn: 899, promoUntil: "2026-12-31" });
      expect(parsed({ promoPriceMxn: "", promoUntil: "  " })).toEqual({ promoPriceMxn: null, promoUntil: null });
      expect(parsed({})).toEqual({ promoPriceMxn: undefined, promoUntil: undefined });
    });

    it("needs both the price and the day, or neither", () => {
      expect(parsed({ promoPriceMxn: "899", promoUntil: "" })).toEqual({ promoUntil: "required" });
      expect(parsed({ promoPriceMxn: "", promoUntil: "2026-12-31" })).toEqual({ promoPriceMxn: "required" });
    });

    it("keeps the promo below the regular price", () => {
      expect(parsed({ promoPriceMxn: "998", promoUntil: "2026-12-31" })).toEqual({ promoPriceMxn: "out_of_range" });
      expect(parsed({ promoPriceMxn: "1200", promoUntil: "2026-12-31" })).toEqual({ promoPriceMxn: "out_of_range" });
    });

    it("rejects a price that is not money and a day that is not a real calendar day", () => {
      expect(parsed({ promoPriceMxn: "8.999", promoUntil: "2026-02-30" })).toEqual({ promoPriceMxn: "invalid", promoUntil: "invalid" });
      expect(parsed({ promoPriceMxn: "899", promoUntil: "31/12/2026" })).toEqual({ promoUntil: "invalid" });
    });
  });
});
