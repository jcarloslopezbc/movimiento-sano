// Price and availability of one technique review (odd/tasks/e15-technique-review.md S2). Pure, no I/O.

export type ReviewSettings = {
  priceMxn: number;
  // Students can buy a review only while it is on sale.
  isActive: boolean;
};

// Stripe's minimum card charge in MXN; the database enforces the same range.
export const MIN_REVIEW_PRICE_MXN = 10;
export const MAX_REVIEW_PRICE_MXN = 99_999.99;

const PRICE_PATTERN = /^\d+(\.\d{1,2})?$/;

// Reads the price the coach types ("350", "$1,200", "349.50").
export function parseReviewPrice(raw: string): { ok: true; value: number } | { ok: false } {
  const cleaned = raw.trim().replace(/^\$/, "").replaceAll(",", "");
  if (!PRICE_PATTERN.test(cleaned)) return { ok: false };
  const value = Number(cleaned);
  return value >= MIN_REVIEW_PRICE_MXN && value <= MAX_REVIEW_PRICE_MXN ? { ok: true, value } : { ok: false };
}
