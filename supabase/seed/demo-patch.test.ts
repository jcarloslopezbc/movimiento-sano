import { describe, expect, it } from "vitest";

import type { DayExercise } from "../../src/features/program/domain/day-exercise.ts";
import { copyInput, EXERCISE_DEMOS, MONTHLY_VIDEOS, planCollapse, planDemoPatch, planExerciseDemos, planMonthlyVideos, type PatchDay, type PatchTemplate } from "./demo-patch.ts";

const day = (id: string, weekFrom: number, weekTo: number, dayIndex: number, videoId: string | null, exerciseCount: number): PatchDay => ({ id, weekFrom, weekTo, dayIndex, videoId, exerciseCount });

const templates: PatchTemplate[] = [
  { id: "home-basic", environment: "home", level: "basic", days: [day("h1", 1, 1, 1, "v1", 0), day("h2", 2, 2, 1, "v2", 0), day("h3", 3, 3, 1, "v3", 0), day("h4", 1, 1, 3, "v4", 0), day("h5", 1, 1, 2, "v5", 2)] },
  { id: "gym-basic", environment: "gym", level: "basic", days: [day("g1", 1, 2, 1, "v1", 6), day("g2", 3, 4, 1, null, 5), day("g3", 1, 2, 3, "v4", 0), day("g4", 1, 2, 2, null, 4)] },
  { id: "home-advanced", environment: "home", level: "advanced", days: [day("a1", 1, 1, 1, "v1", 0)] },
];

describe("planDemoPatch", () => {
  it("removes the day video of every gym day that has one, and no home video", () => {
    expect(planDemoPatch(templates).clearVideos).toEqual([
      { templateId: "gym-basic", dayId: "g1" },
      { templateId: "gym-basic", dayId: "g3" },
    ]);
  });

  it("fills each empty home day from the same-level gym day of its week, skipping days with nothing to copy", () => {
    expect(planDemoPatch(templates).copies).toEqual([
      { fromDayId: "g1", toDayId: "h1" },
      { fromDayId: "g1", toDayId: "h2" },
      { fromDayId: "g2", toDayId: "h3" },
    ]);
  });

  it("plans nothing once the patch is applied", () => {
    const applied = templates.map((t) => ({ ...t, days: t.days.map((d) => ({ ...d, videoId: t.environment === "gym" ? null : d.videoId, exerciseCount: ["h1", "h2", "h3"].includes(d.id) ? 6 : d.exerciseCount })) }));
    expect(planDemoPatch(applied)).toEqual({ clearVideos: [], copies: [] });
  });
});

describe("copyInput", () => {
  it("keeps the prescription and drops the stored identity", () => {
    const row: DayExercise = {
      id: "r1", dayId: "g1", position: 2, exerciseName: "Sentadilla", alternativeExerciseName: null,
      exerciseId: "e1", alternativeExerciseId: null, setsScheme: [{ count: 3, unit: "reps", amount: 10 }],
      restSeconds: 90, restSecondsMax: null, tempo: "2-0-1-0", intensityType: "rpe", intensityValue: 8, intensityValueMax: null,
      secondIntensityType: "rir", secondIntensityValue: 2, secondIntensityValueMax: null, perSide: "leg",
      goalTag: null, supersetGroup: null, requiresReview: false, notesMd: "Nota",
    };
    const { id, dayId, position, exerciseName, alternativeExerciseName, ...expected } = row;
    void [id, dayId, position, exerciseName, alternativeExerciseName];
    expect(copyInput(row)).toEqual(expected);
  });
});

describe("planCollapse", () => {
  const t = (id: string, environment: "home" | "gym", level: "basic" | "intermediate" | "advanced" | null, title: string) => ({ id, environment, level, title });

  it("keeps the basic routine of each environment for every level, without the level in its title, and drops the rest", () => {
    expect(
      planCollapse([
        t("hb", "home", "basic", "Casa (8 semanas) · básico"),
        t("hi", "home", "intermediate", "Casa (8 semanas) · intermedio"),
        t("gb", "gym", "basic", "Gym 8 semanas · básico"),
        t("ga", "gym", "advanced", "Gym 8 semanas · avanzado"),
      ]),
    ).toEqual({ keep: [{ id: "hb", title: "Casa (8 semanas)" }, { id: "gb", title: "Gym 8 semanas" }], drop: ["hi", "ga"] });
  });

  it("plans nothing once every environment has a single routine for every level", () => {
    expect(planCollapse([t("hb", "home", null, "Casa (8 semanas)"), t("gb", "gym", null, "Gym 8 semanas")])).toEqual({ keep: [], drop: [] });
  });
});

// Real monthly classes on the home days (user, 2026-12-19): two weeks per month (March, August,
// October, November 2025), Monday-Friday classes on days 1, 2, 4 and 5, the Wednesday or mobility
// class on day 3 when the month has one (none otherwise), and October's welcome on the program.
describe("planMonthlyVideos", () => {
  const day = (id: string, week: number, dayIndex: number) => ({ id, weekFrom: week, weekTo: week, dayIndex });

  it("gives each home day the class of its month and weekday", () => {
    const plan = planMonthlyVideos([day("w1d1", 1, 1), day("w2d5", 2, 5), day("w3d2", 3, 2), day("w8d4", 8, 4)]);
    expect(plan.days).toEqual([
      { dayId: "w1d1", guid: MONTHLY_VIDEOS[0]!.days[1] },
      { dayId: "w2d5", guid: MONTHLY_VIDEOS[0]!.days[5] },
      { dayId: "w3d2", guid: MONTHLY_VIDEOS[1]!.days[2] },
      { dayId: "w8d4", guid: MONTHLY_VIDEOS[3]!.days[4] },
    ]);
    expect(plan.welcome).toBe("78a08810-79ef-44d7-8f99-534285efa3c1");
  });

  it("uses the month's Wednesday or mobility class on day 3, and no video when it has none", () => {
    const plan = planMonthlyVideos([day("mar", 1, 3), day("ago", 3, 3), day("oct", 5, 3), day("nov", 7, 3)]);
    expect(plan.days.map((d) => d.guid)).toEqual(["933efdce-0a27-4695-8695-9854fbff7385", "ace622f7-cb26-426e-85f4-dfe214e852f2", null, null]);
  });

  it("leaves days outside the 8 weeks alone", () => {
    expect(planMonthlyVideos([day("w9", 9, 1)]).days).toEqual([]);
  });
});

// Exercise demos from the Bunny collection "Biblioteca de ejercicios" (user, 2026-12-19): each exercise
// gets the clip of the same movement, or none when the collection has no clip of it; never a random
// video (the library also holds private client recordings).
describe("planExerciseDemos", () => {
  it("gives each exercise the demo of its movement, ignoring case and accents", () => {
    expect(planExerciseDemos([{ id: "e1", name: "Remo unilateral" }, { id: "e2", name: "PESO MUERTO RUMANO" }, { id: "e3", name: "Sentadilla búlgara con déficit" }])).toEqual([
      { exerciseId: "e1", guid: EXERCISE_DEMOS["remo unilateral"] },
      { exerciseId: "e2", guid: EXERCISE_DEMOS["peso muerto rumano"] },
      { exerciseId: "e3", guid: EXERCISE_DEMOS["sentadilla bulgara con deficit"] },
    ]);
  });

  it("clears the demo of an exercise the collection has no clip of", () => {
    expect(planExerciseDemos([{ id: "e4", name: "Step-up" }, { id: "e5", name: "Remo gorila" }])).toEqual([
      { exerciseId: "e4", guid: null },
      { exerciseId: "e5", guid: null },
    ]);
  });

  it("only uses clips of the exercise collection", () => {
    expect(new Set(Object.values(EXERCISE_DEMOS).filter(Boolean)).size).toBe(11);
  });
});
