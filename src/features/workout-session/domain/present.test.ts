import { describe, expect, it } from "vitest";

import { formatIntensity, formatRest } from "./present";

describe("formatRest", () => {
  it("shows the rest or its range in seconds, nothing without one", () => {
    expect(formatRest({ restSeconds: 90, restSecondsMax: null })).toBe("Descanso 90 s");
    expect(formatRest({ restSeconds: 60, restSecondsMax: 90 })).toBe("Descanso 60-90 s");
    expect(formatRest({ restSeconds: null, restSecondsMax: null })).toBeNull();
  });
});

describe("formatIntensity", () => {
  it("shows RPE, RIR or % RM with its range", () => {
    expect(formatIntensity({ intensityType: "rpe", intensityValue: 7, intensityValueMax: 8 })).toBe("RPE 7-8");
    expect(formatIntensity({ intensityType: "rir", intensityValue: 2, intensityValueMax: null })).toBe("RIR 2");
    expect(formatIntensity({ intensityType: "pct_rm", intensityValue: 70, intensityValueMax: null })).toBe("70% RM");
    expect(formatIntensity({ intensityType: null, intensityValue: null, intensityValueMax: null })).toBeNull();
  });
});

describe("formatIntensity with two scales", () => {
  it("joins both intensities with a slash, like the guide writes them", () => {
    expect(
      formatIntensity({
        intensityType: "rir",
        intensityValue: 2,
        intensityValueMax: null,
        secondIntensityType: "rpe",
        secondIntensityValue: 7,
        secondIntensityValueMax: 8,
      }),
    ).toBe("RIR 2 / RPE 7-8");
    expect(
      formatIntensity({
        intensityType: "rpe",
        intensityValue: 8,
        intensityValueMax: null,
        secondIntensityType: null,
        secondIntensityValue: null,
        secondIntensityValueMax: null,
      }),
    ).toBe("RPE 8");
  });
});
