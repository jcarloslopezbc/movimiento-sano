import { describe, expect, it } from "vitest";

import { isPermanentRefusal } from "./supabase-enrollment-repository";

describe("isPermanentRefusal", () => {
  it("treats data errors, constraint violations and an unknown offer as final", () => {
    for (const code of ["22P02", "22004", "23502", "23514", "P0002"]) expect(isPermanentRefusal(code)).toBe(true);
  });

  it("lets Stripe retry a unique violation from two deliveries racing, and any other error", () => {
    for (const code of ["23505", "40001", "57014", "08006", undefined]) expect(isPermanentRefusal(code)).toBe(false);
  });
});
