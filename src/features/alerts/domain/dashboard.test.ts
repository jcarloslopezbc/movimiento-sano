import { describe, expect, it } from "vitest";

import { averageAdherence, studentAlertStatus } from "./dashboard";

describe("averageAdherence", () => {
  it("averages the students who have an adherence, rounded", () => {
    expect(averageAdherence([80, 90, 75])).toBe(82);
  });
  it("leaves out students without prescribed days", () => {
    expect(averageAdherence([100, null, 50])).toBe(75);
  });
  it("is null when nobody has one", () => {
    expect(averageAdherence([])).toBeNull();
    expect(averageAdherence([null, null])).toBeNull();
  });
});

describe("studentAlertStatus", () => {
  it("shows no alerts as such", () => {
    expect(studentAlertStatus([])).toEqual({ label: "Sin alertas", tone: "success" });
  });
  it("prioritises pain over fatigue over inactivity", () => {
    expect(studentAlertStatus(["inactive", "high_fatigue_streak", "pain_reported"]).label).toBe("Alerta dolor");
    expect(studentAlertStatus(["inactive", "high_fatigue_streak"]).label).toBe("Fatiga alta");
    expect(studentAlertStatus(["inactive"]).label).toBe("Inactiva");
  });
});
