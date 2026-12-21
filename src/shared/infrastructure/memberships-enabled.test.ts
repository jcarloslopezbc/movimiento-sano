import { describe, expect, it } from "vitest";

import { membershipsEnabled } from "./memberships-enabled";

describe("membershipsEnabled", () => {
  it("is on only for \"true\"", () => {
    expect(membershipsEnabled({ MEMBERSHIPS_ENABLED: "true" })).toBe(true);
    expect(membershipsEnabled({ MEMBERSHIPS_ENABLED: " TRUE " })).toBe(true);
  });

  it("is off when unset, empty or anything else", () => {
    expect(membershipsEnabled({})).toBe(false);
    for (const value of ["", "false", "1", "yes", "0"]) expect(membershipsEnabled({ MEMBERSHIPS_ENABLED: value })).toBe(false);
  });

  it("reads the process environment by default, per call", () => {
    const previous = process.env.MEMBERSHIPS_ENABLED;
    try {
      process.env.MEMBERSHIPS_ENABLED = "true";
      expect(membershipsEnabled()).toBe(true);
      delete process.env.MEMBERSHIPS_ENABLED;
      expect(membershipsEnabled()).toBe(false);
    } finally {
      if (previous === undefined) delete process.env.MEMBERSHIPS_ENABLED;
      else process.env.MEMBERSHIPS_ENABLED = previous;
    }
  });
});
