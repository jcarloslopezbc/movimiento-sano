// Selling a program by periods (odd/tasks/e2-sale-periods.md S1-S2): the monthly blocks of the program form
// periods of N months, and offers sell N consecutive periods (or the whole program) at a price
// with an access duration. Pure, no I/O.

import { checked, collect, type FieldResult, INTEGER_PATTERN, MAX_INTEGER, number, type Raw, type RawField, requiredText, text, type Validated } from "./validation";

export type OfferInput = {
  title: string;
  // Consecutive periods sold; null = the whole program.
  periods: number | null;
  priceMxn: number;
  // Months of access from the purchase (S5).
  accessMonths: number;
  isActive: boolean;
};

export type Offer = OfferInput & { id: string; programId: string };

const PRICE_PATTERN = /^\d+(\.\d{1,2})?$/;
const MAX_PRICE_MXN = 99_999_999.99;
const MAX_ACCESS_MONTHS = 60;

// Periods the program's `blockCount` blocks make up.
export function periodCount(monthsPerPeriod: number, blockCount: number): number {
  return Math.ceil(blockCount / monthsPerPeriod);
}

export function periodOfBlock(blockPosition: number, monthsPerPeriod: number): number {
  return Math.floor((blockPosition - 1) / monthsPerPeriod) + 1;
}

// The periods a routine's blocks fall in, once each and in order.
export function periodsOfBlocks(blockPositions: readonly number[], monthsPerPeriod: number): number[] {
  return [...new Set(blockPositions.map((position) => periodOfBlock(position, monthsPerPeriod)))].sort((a, b) => a - b);
}

function periods(raw: RawField): FieldResult<number | null> {
  return text(raw) ? number(raw, { min: 1, max: MAX_INTEGER, pattern: INTEGER_PATTERN, required: true }) : { value: null };
}

export function parseOfferInput(raw: Raw<OfferInput>): Validated<OfferInput> {
  return collect<OfferInput>({
    title: requiredText(raw.title),
    periods: periods(raw.periods),
    priceMxn: number(raw.priceMxn, { min: 0, max: MAX_PRICE_MXN, pattern: PRICE_PATTERN, required: true }) as FieldResult<number>,
    accessMonths: number(raw.accessMonths, { min: 1, max: MAX_ACCESS_MONTHS, pattern: INTEGER_PATTERN, required: true }) as FieldResult<number>,
    isActive: { value: checked(raw.isActive) },
  });
}
