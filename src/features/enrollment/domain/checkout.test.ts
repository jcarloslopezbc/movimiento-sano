import { describe, expect, it } from "vitest";

import { type CompletedCheckout, paidTheQuotedPrice, toCents } from "./checkout";

const checkout: CompletedCheckout = { sessionId: "cs_1", userId: "u1", offerId: "o1", amountCents: 199990, quotedCents: 199990, currency: "mxn", paid: true };

describe("toCents", () => {
  it("converts a price with centavos exactly", () => {
    expect(toCents(1999.9)).toBe(199990);
    expect(toCents(0.29)).toBe(29);
    expect(toCents(1234.56)).toBe(123456);
  });
});

describe("paidTheQuotedPrice", () => {
  it("accepts the price the session was created with, in MXN", () => {
    expect(paidTheQuotedPrice(checkout)).toBe(true);
  });

  it("refuses another amount, another currency or no quoted price", () => {
    expect(paidTheQuotedPrice({ ...checkout, amountCents: 100 })).toBe(false);
    expect(paidTheQuotedPrice({ ...checkout, currency: "usd" })).toBe(false);
    expect(paidTheQuotedPrice({ ...checkout, quotedCents: -1 })).toBe(false);
  });
});
