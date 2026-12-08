import { describe, expect, it } from "vitest";

import { parseReviewPrice } from "./review-settings";

describe("parseReviewPrice", () => {
  it("reads pesos with up to two decimals", () => {
    expect(parseReviewPrice("350")).toEqual({ ok: true, value: 350 });
    expect(parseReviewPrice(" 349.50 ")).toEqual({ ok: true, value: 349.5 });
  });

  it("accepts a leading $ and thousands separators", () => {
    expect(parseReviewPrice("$1,200")).toEqual({ ok: true, value: 1200 });
  });

  it("refuses less than the 10 MXN card minimum", () => {
    expect(parseReviewPrice("9.99")).toEqual({ ok: false });
  });

  it("refuses more than 99,999.99", () => {
    expect(parseReviewPrice("100000")).toEqual({ ok: false });
  });

  it("refuses blanks, text and three decimals", () => {
    for (const raw of ["", "  ", "abc", "10.999", "-50"]) expect(parseReviewPrice(raw)).toEqual({ ok: false });
  });
});
