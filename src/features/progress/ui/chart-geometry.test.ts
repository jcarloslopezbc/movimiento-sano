import { describe, expect, it } from "vitest";

import { chartGeometry, formatKg } from "./chart-geometry";

const TODAY = "2026-12-04";
const points = [
  { weekStart: "2026-11-02", weekEnd: "2026-11-08", weightKg: 60, reps: 10 },
  { weekStart: "2026-11-21", weekEnd: "2026-11-27", weightKg: 50, reps: 8 },
  { weekStart: "2026-11-28", weekEnd: "2026-12-04", weightKg: 55, reps: 10 },
];

describe("chartGeometry", () => {
  it("places points by week, heavier higher, and labels the current week as today", () => {
    const geometry = chartGeometry(points, TODAY);
    expect(geometry.dots).toHaveLength(3);
    expect(geometry.dots[0]!.x).toBeLessThan(geometry.dots[1]!.x);
    expect(geometry.dots[1]!.x).toBeLessThan(geometry.dots[2]!.x);
    expect(geometry.dots[0]!.y).toBeLessThan(geometry.dots[1]!.y);
    expect(geometry.dots[2]!.label).toBe("Hoy");
    expect(geometry.dots[0]!.label).toBe("8 nov");
  });

  it("covers every weight with the y axis and ticks it in whole kilograms", () => {
    const geometry = chartGeometry(points, TODAY);
    const values = geometry.ticks.map((tick) => tick.value);
    expect(Math.min(...values)).toBeLessThanOrEqual(50);
    expect(Math.max(...values)).toBeGreaterThanOrEqual(60);
    expect(values.every(Number.isInteger)).toBe(true);
  });

  it("draws a line only from two points and still handles one", () => {
    expect(chartGeometry(points.slice(0, 1), TODAY).line).toBe("");
    expect(chartGeometry(points, TODAY).line.startsWith("M")).toBe(true);
    expect(chartGeometry(points.slice(0, 1), TODAY).dots).toHaveLength(1);
  });
});

describe("formatKg", () => {
  it("drops useless decimals", () => {
    expect(formatKg(60)).toBe("60");
    expect(formatKg(42.5)).toBe("42.5");
  });
});
