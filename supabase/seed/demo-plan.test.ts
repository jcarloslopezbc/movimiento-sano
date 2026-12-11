import { describe, expect, it } from "vitest";

import { buildDemoPlan, pickVideos, WIPE_TABLES } from "./demo-plan";

const plan = buildDemoPlan();

describe("buildDemoPlan", () => {
  it("is an 8-week program of 2 blocks of 4 weeks, published, with routines mapped at offsets 0 and 4", () => {
    expect(plan.program).toMatchObject({ slug: "mujer-fuerte", kind: "mujer_fuerte", durationWeeks: 8, isPublished: true });
    expect(plan.blocks.map((b) => [b.block.position, b.weekOffset, b.weeks.map((w) => w.position)])).toEqual([
      [1, 0, [1, 2, 3, 4]],
      [2, 4, [1, 2, 3, 4]],
    ]);
  });

  it("has one home and one gym routine for every level, so any onboarding level sees the program", () => {
    expect(plan.routines.map((r) => [r.template.environment, r.template.level, r.template.title])).toEqual([
      ["home", null, "Casa (8 semanas)"],
      ["gym", null, "Gimnasio (8 semanas)"],
    ]);
    for (const routine of plan.routines) expect(routine.template.coverWeeks).toBe(8);
  });

  it("follows the Wix order: 5 days every week in both versions", () => {
    const wix = ["Tren inferior", "Tren superior + cardio", "Core pilates", "Tren inferior", "Tren superior + cardio"];
    const home = plan.routines.find((r) => r.template.environment === "home")!;
    const gym = plan.routines.find((r) => r.template.environment === "gym")!;
    for (let week = 1; week <= 8; week += 1) {
      const homeWeek = home.days.filter((d) => d.weekFrom <= week && week <= d.weekTo);
      expect(homeWeek.map((d) => [d.dayIndex, d.title])).toEqual(wix.map((title, i) => [i + 1, title]));
      const gymWeek = gym.days.filter((d) => d.weekFrom <= week && week <= d.weekTo).sort((a, b) => a.dayIndex - b.dayIndex);
      expect(gymWeek.map((d) => d.dayIndex)).toEqual([1, 2, 3, 4, 5]);
    }
    expect(home.days).toHaveLength(40);
    expect(gym.days).toHaveLength(20);
  });

  it("gives every home day the exercises of the gym day of its week; the pilates day has none", () => {
    const home = plan.routines.find((r) => r.template.environment === "home")!;
    const gym = plan.routines.find((r) => r.template.environment === "gym")!;
    for (const day of home.days) {
      const source = gym.days.find((d) => d.dayIndex === day.dayIndex && d.weekFrom <= day.weekFrom && day.weekFrom <= d.weekTo)!;
      expect(day.exercises).toEqual(source.exercises);
    }
    expect(home.days.filter((d) => d.dayIndex === 3).every((d) => d.exercises.length === 0)).toBe(true);
    expect(home.days.find((d) => d.weekFrom === 2 && d.dayIndex === 1)!.exercises.map((e) => e.exercise)).toEqual(["Puentes", "Peso muerto rumano", "Step-up", "Abducción en polea"]);
  });

  it("takes the gym exercises from the PDF; the pilates day is video-only", () => {
    const gym = plan.routines.find((r) => r.template.environment === "gym")!;
    const first = gym.days.find((d) => d.weekFrom === 1 && d.dayIndex === 1)!;
    expect(first.exercises.map((e) => e.exercise)).toEqual(["Puentes", "Peso muerto rumano", "Step-up", "Abducción en polea"]);
    expect(first.exercises[0]).toMatchObject({ setsScheme: "15×1 + 10×3", restSeconds: "120", intensityValue: "8", goalTag: "strength" });
    const pilates = gym.days.filter((d) => d.dayIndex === 3);
    expect(pilates.map((d) => [d.weekFrom, d.weekTo, d.exercises.length])).toEqual([
      [1, 2, 0],
      [3, 4, 0],
      [5, 6, 0],
      [7, 8, 0],
    ]);
    const lastAdduction = gym.days.find((d) => d.weekFrom === 7 && d.dayIndex === 4)!.exercises[3]!;
    expect(lastAdduction).toMatchObject({ exercise: "Aducción en máquina", setsScheme: "máx×3" });
  });

  it("sells the whole program and has a welcome with the Wix equipment links", () => {
    expect(plan.offer).toMatchObject({ periods: null, accessMonths: 2, isActive: true });
    expect(plan.offer.priceMxn).toBeGreaterThan(0);
    expect(plan.welcomeMd).toBeTruthy();
    expect(plan.equipment).toEqual([
      { name: "Aro de pilates", url: "https://amzn.to/40mD3wv" },
      { name: "Ligas de resistencia de tela", url: "https://amzn.to/4jL7vrR" },
      { name: "Ligas de resistencia de plástico", url: "https://amzn.to/4gph8t2" },
    ]);
  });
});

describe("pickVideos", () => {
  it("gives one video per slot, without repeats while the pool lasts", () => {
    const picked = pickVideos(["a", "b", "c"], 3, () => 0.5);
    expect([...picked].sort()).toEqual(["a", "b", "c"]);
    const more = pickVideos(["a", "b"], 5, () => 0.1);
    expect(more).toHaveLength(5);
    expect(more.every((id) => id === "a" || id === "b")).toBe(true);
  });

  it("refuses an empty pool", () => {
    expect(() => pickVideos([], 1, Math.random)).toThrow();
  });
});

describe("WIPE_TABLES", () => {
  it("removes history and payments before enrollments and programs, and never touches accounts or the library", () => {
    const at = (table: string) => WIPE_TABLES.indexOf(table);
    expect(at("set_logs")).toBeLessThan(at("workout_sessions"));
    expect(at("payments")).toBeLessThan(at("enrollments"));
    expect(at("enrollments")).toBeLessThan(at("programs"));
    expect(at("programs")).toBeLessThan(at("exercises"));
    for (const table of ["alerts", "check_ins", "habit_checks", "technique_reviews"]) expect(at(table)).toBeGreaterThanOrEqual(0);
    for (const kept of ["profiles", "users", "library_items", "videos", "onboarding_answers", "habits"]) expect(WIPE_TABLES).not.toContain(kept);
  });
});
