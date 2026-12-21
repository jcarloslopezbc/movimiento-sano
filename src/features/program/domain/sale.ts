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
  // Launch price (odd/tasks/e27-strength-launch.md S5) and the last day it is in force (YYYY-MM-DD,
  // inclusive): both or neither. Undefined = the form did not send them, so the stored ones stay.
  promoPriceMxn?: number | null;
  promoUntil?: string | null;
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

const CALENDAR_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

function promoUntil(raw: RawField): FieldResult<string | null | undefined> {
  if (raw === undefined) return { value: undefined };
  const value = text(raw);
  if (!value) return { value: null };
  const match = CALENDAR_DAY.exec(value);
  if (!match) return { problem: "invalid" };
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  const real = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return real ? { value } : { problem: "invalid" };
}

function promoPrice(raw: RawField): FieldResult<number | null | undefined> {
  if (raw === undefined) return { value: undefined };
  return number(raw, { min: 0, max: MAX_PRICE_MXN, pattern: PRICE_PATTERN, required: false });
}

const given = (field: FieldResult<unknown>) => "value" in field && field.value !== undefined && field.value !== null;

export function parseOfferInput(raw: Raw<OfferInput>): Validated<OfferInput> {
  const price = number(raw.priceMxn, { min: 0, max: MAX_PRICE_MXN, pattern: PRICE_PATTERN, required: true }) as FieldResult<number>;
  let promoPriceField = promoPrice(raw.promoPriceMxn);
  let promoUntilField = promoUntil(raw.promoUntil);
  // Both or neither, and the promo is below the regular price.
  if (given(promoPriceField) && "value" in promoUntilField && !given(promoUntilField)) promoUntilField = { problem: "required" };
  if (given(promoUntilField) && "value" in promoPriceField && !given(promoPriceField)) promoPriceField = { problem: "required" };
  if (given(promoPriceField) && "value" in price && (promoPriceField as { value: number }).value >= price.value) promoPriceField = { problem: "out_of_range" };
  return collect<OfferInput>({
    title: requiredText(raw.title),
    periods: periods(raw.periods),
    priceMxn: price,
    accessMonths: number(raw.accessMonths, { min: 1, max: MAX_ACCESS_MONTHS, pattern: INTEGER_PATTERN, required: true }) as FieldResult<number>,
    isActive: { value: checked(raw.isActive) },
    promoPriceMxn: promoPriceField,
    promoUntil: promoUntilField,
  });
}
