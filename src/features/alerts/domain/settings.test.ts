import { describe, expect, it } from "vitest";

import { parseAlertSettings } from "./settings";

describe("parseAlertSettings", () => {
  it("accepts the thresholds as whole numbers", () => {
    expect(parseAlertSettings({ fatigueThreshold: "8", fatigueWeeks: "2", inactiveDays: "10" })).toEqual({
      ok: true,
      value: { fatigueThreshold: 8, fatigueWeeks: 2, inactiveDays: 10 },
    });
  });

  it("accepts the edges of each range", () => {
    expect(parseAlertSettings({ fatigueThreshold: "1", fatigueWeeks: "12", inactiveDays: "365" }).ok).toBe(true);
    expect(parseAlertSettings({ fatigueThreshold: "10", fatigueWeeks: "1", inactiveDays: "1" }).ok).toBe(true);
  });

  it("rejects values outside the database ranges, naming the field", () => {
    expect(parseAlertSettings({ fatigueThreshold: "11", fatigueWeeks: "0", inactiveDays: "366" })).toEqual({
      ok: false,
      errors: { fatigueThreshold: "out_of_range", fatigueWeeks: "out_of_range", inactiveDays: "out_of_range" },
    });
  });

  it("rejects empty, decimal and non numeric text", () => {
    expect(parseAlertSettings({ fatigueThreshold: "", fatigueWeeks: "2.5", inactiveDays: "diez" })).toEqual({
      ok: false,
      errors: { fatigueThreshold: "invalid", fatigueWeeks: "invalid", inactiveDays: "invalid" },
    });
  });

  it("ignores surrounding spaces", () => {
    expect(parseAlertSettings({ fatigueThreshold: " 9 ", fatigueWeeks: "3", inactiveDays: "14" }).ok).toBe(true);
  });
});
