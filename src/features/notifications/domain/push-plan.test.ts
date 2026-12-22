import { describe, expect, it } from "vitest";

import { pushPlan } from "./schedule";

const night = new Date("2026-12-22T05:00:00Z"); // 23:00 Mexico City
const noon = new Date("2026-12-22T18:00:00Z"); // 12:00 Mexico City

describe("pushPlan", () => {
  it("stops ringing a regular student notice after two pushes that day", () => {
    expect(pushPlan("student", "normal", 1, noon).push).toBe(true);
    expect(pushPlan("student", "normal", 2, noon).push).toBe(false);
    expect(pushPlan("student", "normal", 9, noon).push).toBe(false);
  });

  it("still rings what she caused herself, however many notices she already got", () => {
    expect(pushPlan("student", "urgent", 9, night).push).toBe(true);
    expect(pushPlan("student", "urgent", 9, night).at.toISOString()).toBe(night.toISOString());
  });

  it("never caps or holds staff notices", () => {
    expect(pushPlan("staff", "normal", 9, night).push).toBe(true);
    expect(pushPlan("staff", "normal", 9, night).at.toISOString()).toBe(night.toISOString());
  });

  it("schedules a regular student notice for 08:00 when it is quiet", () => {
    const plan = pushPlan("student", "normal", 0, night);
    expect(plan.push).toBe(true);
    expect(plan.at.toISOString()).toBe("2026-12-22T14:00:00.000Z");
  });
});
