import { describe, expect, it } from "vitest";

import { adjustRest, describeTempo, formatClock, remainingSeconds, startRest } from "./rest-and-tempo";

describe("describeTempo", () => {
  it("spells out a four-phase tempo", () => {
    expect(describeTempo("3-1-2-0")).toBe("Baja en 3 s · Pausa 1 s abajo · Sube en 2 s · Sin pausa arriba");
  });

  it("reads 0 as no pause and X as an explosive lift", () => {
    expect(describeTempo("2-0-X-1")).toBe("Baja en 2 s · Sin pausa abajo · Sube explosivo · Pausa 1 s arriba");
  });

  it("leaves any other format undescribed (TUT2 is shown as written)", () => {
    expect(describeTempo("TUT2")).toBeNull();
    expect(describeTempo("3-1-2")).toBeNull();
    expect(describeTempo("")).toBeNull();
  });
});

describe("rest timer", () => {
  const now = 1_000_000;

  it("starts with the exercise's rest and counts down by the clock", () => {
    const timer = startRest(90, now);
    expect(remainingSeconds(timer, now)).toBe(90);
    expect(remainingSeconds(timer, now + 30_400)).toBe(60);
    expect(remainingSeconds(timer, now + 95_000)).toBe(0);
  });

  it("adds or takes 15 seconds, never below zero", () => {
    const timer = startRest(20, now);
    expect(remainingSeconds(adjustRest(timer, 15, now), now)).toBe(35);
    expect(remainingSeconds(adjustRest(timer, -15, now), now)).toBe(5);
    expect(remainingSeconds(adjustRest(adjustRest(timer, -15, now), -15, now), now)).toBe(0);
  });
});

describe("formatClock", () => {
  it("shows minutes and seconds with two digits", () => {
    expect(formatClock(105)).toBe("01:45");
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(600)).toBe("10:00");
  });
});
