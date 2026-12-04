import { describe, expect, it } from "vitest";

import { type CheckoutOffer, type CompletedCheckout, paidTheOfferPrice, toCents } from "./checkout";

const offer: CheckoutOffer = { id: "o1", programId: "p1", title: "Year", priceMxn: 1999.9, accessMonths: 12, isActive: true };
const checkout: CompletedCheckout = { sessionId: "cs_1", userId: "u1", offerId: "o1", amountCents: 199990, currency: "mxn", paid: true };

describe("toCents", () => {
  it("converts a price with centavos exactly", () => {
    expect(toCents(1999.9)).toBe(199990);
    expect(toCents(0.29)).toBe(29);
    expect(toCents(1234.56)).toBe(123456);
  });
});

describe("paidTheOfferPrice", () => {
  it("accepts the offer price in MXN", () => {
    expect(paidTheOfferPrice(checkout, offer)).toBe(true);
  });

  it("refuses another amount or another currency", () => {
    expect(paidTheOfferPrice({ ...checkout, amountCents: 100 }, offer)).toBe(false);
    expect(paidTheOfferPrice({ ...checkout, currency: "usd" }, offer)).toBe(false);
  });
});
