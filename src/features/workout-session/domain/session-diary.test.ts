import { describe, expect, it } from "vitest";

import { parseDiary } from "./session-diary";

// odd/tasks/e14-wix-parity.md S3: "¿Cómo me sentí?", "¿En qué tengo que mejorar?" and the session RPE.
describe("parseDiary", () => {
  it("trims the texts, leaves blank answers empty and keeps the RPE", () => {
    expect(parseDiary({ feeling: "  Con energía ", toImprove: "   ", rpe: "8" })).toEqual({ feeling: "Con energía", toImprove: null, rpe: 8 });
    expect(parseDiary({ feeling: "", toImprove: "Bajar lento", rpe: "" })).toEqual({ feeling: null, toImprove: "Bajar lento", rpe: null });
  });

  it("refuses an RPE outside 1-10 or not a whole number, and texts over 1000 characters", () => {
    expect(parseDiary({ feeling: null, toImprove: null, rpe: "11" })).toBeNull();
    expect(parseDiary({ feeling: null, toImprove: null, rpe: "0" })).toBeNull();
    expect(parseDiary({ feeling: null, toImprove: null, rpe: "7.5" })).toBeNull();
    expect(parseDiary({ feeling: "x".repeat(1001), toImprove: null, rpe: null })).toBeNull();
    expect(parseDiary({ feeling: null, toImprove: "x".repeat(1001), rpe: null })).toBeNull();
    expect(parseDiary({ feeling: "x".repeat(1000), toImprove: null, rpe: "10" })).toEqual({ feeling: "x".repeat(1000), toImprove: null, rpe: 10 });
  });

  it("refuses an empty diary", () => {
    expect(parseDiary({ feeling: " ", toImprove: null, rpe: "" })).toBeNull();
  });
});
