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
});
