// Response deadline of a technique review (odd/tasks/e15-technique-review.md S5): "hasta 3 dias
// habiles" after the upload, at the same Mexico City time on the third business day (Monday to
// Friday) after the upload day. Holidays are not excluded. Pure, no I/O.

export const REVIEW_BUSINESS_DAYS = 3;

// Mexico City has been UTC-6 all year since daylight saving ended in 2022.
const MEXICO_CITY_OFFSET_MS = -6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function reviewDueAt(uploadedAt: Date, businessDays = REVIEW_BUSINESS_DAYS): Date {
  // Work on the Mexico City wall clock expressed as UTC, then shift back.
  let local = uploadedAt.getTime() + MEXICO_CITY_OFFSET_MS;
  let counted = 0;
  while (counted < businessDays) {
    local += DAY_MS;
    const weekday = new Date(local).getUTCDay();
    if (weekday !== 0 && weekday !== 6) counted += 1;
  }
  return new Date(local - MEXICO_CITY_OFFSET_MS);
}
