import { describe, expect, it } from "vitest";

import { reviewDueAt } from "./deadline";

// Mexico City is UTC-6 all year (no daylight saving since 2022).
describe("reviewDueAt", () => {
  it("is 3 business days later at the same time when sent on a Monday", () => {
    // Monday 7 Dec 2026, 10:00 CDMX → Thursday 10 Dec, 10:00 CDMX.
    expect(reviewDueAt(new Date("2026-12-07T16:00:00Z")).toISOString()).toBe("2026-12-10T16:00:00.000Z");
  });

  it("skips the weekend when sent on a Thursday", () => {
    // Thursday 10 Dec 2026 → Tuesday 15 Dec.
    expect(reviewDueAt(new Date("2026-12-10T16:00:00Z")).toISOString()).toBe("2026-12-15T16:00:00.000Z");
  });

  it("counts from Monday when sent on a weekend", () => {
    // Saturday 12 Dec 2026, 10:00 CDMX → Wednesday 16 Dec, 10:00 CDMX.
    expect(reviewDueAt(new Date("2026-12-12T16:00:00Z")).toISOString()).toBe("2026-12-16T16:00:00.000Z");
  });

  it("uses the Mexico City date, not the UTC one, late at night", () => {
    // Friday 11 Dec 2026, 23:00 CDMX (Saturday 05:00 UTC) → Wednesday 16 Dec, 23:00 CDMX.
    expect(reviewDueAt(new Date("2026-12-12T05:00:00Z")).toISOString()).toBe("2026-12-17T05:00:00.000Z");
  });
});
