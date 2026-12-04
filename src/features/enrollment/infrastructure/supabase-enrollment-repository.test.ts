import { describe, expect, it } from "vitest";

import { isPermanentRefusal, transferRefusalReason } from "./supabase-enrollment-repository";

describe("isPermanentRefusal", () => {
  it("treats data errors, constraint violations and an unknown offer as final", () => {
    for (const code of ["22P02", "22004", "23502", "23514", "P0002"]) expect(isPermanentRefusal(code)).toBe(true);
  });

  it("lets Stripe retry a unique violation from two deliveries racing, and any other error", () => {
    for (const code of ["23505", "40001", "57014", "08006", undefined]) expect(isPermanentRefusal(code)).toBe(false);
  });
});

describe("transferRefusalReason", () => {
  it("maps the request_transfer errors", () => {
    expect(transferRefusalReason("55000")).toBe("disabled");
    expect(transferRefusalReason("P0002")).toBe("not_on_sale");
    expect(transferRefusalReason("23514")).toBe("nothing_to_buy");
    expect(transferRefusalReason("42501")).toBe("unauthenticated");
  });

  it("leaves anything else as a storage failure", () => {
    expect(transferRefusalReason("40001")).toBeNull();
    expect(transferRefusalReason(undefined)).toBeNull();
  });
});
