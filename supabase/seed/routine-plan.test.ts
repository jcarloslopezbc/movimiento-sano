import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { formatSetsScheme } from "../../src/features/program/domain/day-exercise";
import { dayExerciseInput, parseRoutinePlan, type RoutinePlan } from "./routine-plan";

const json: unknown = JSON.parse(readFileSync(new URL("./rutina-gym-base.json", import.meta.url), "utf8"));
const plan = parseRoutinePlan(json);
const ID_A = "00000000-0000-4000-8000-00000000000a";
const ID_B = "00000000-0000-4000-8000-00000000000b";

type Row = Record<string, unknown>;
type Raw = { routine: Row; exercises: string[]; days: (Row & { exercises: Row[] })[] };

const day = (p: Raw, index: number) => p.days[index]!;
const row = (p: Raw, d: number, r: number) => day(p, d).exercises[r]!;

// A copy of the real plan to break one rule at a time.
function broken(change: (copy: Raw) => void): unknown {
  const copy = structuredClone(json) as Raw;
  change(copy);
  return copy;
}

describe("the base gym routine file", () => {
  it("parses with 16 days and days 1 to 4 in every week pair", () => {
    expect(plan.days).toHaveLength(16);
    for (const [weekFrom, weekTo] of [[1, 2], [3, 4], [5, 6], [7, 8]]) {
      const days = plan.days.filter((d) => d.weekFrom === weekFrom && d.weekTo === weekTo);
      expect(days.map((d) => d.dayIndex).sort()).toEqual([1, 2, 3, 4]);
    }
  });

  it("is the gym routine of the guide program, 8 weeks, mapped to no block", () => {
    expect(plan.programSlug).toBe("guia-anual");
    expect(plan.routine).toMatchObject({ environment: "gym", level: "intermediate", title: "Gimnasio base (8 semanas)", coverWeeks: 8 });
    expect(plan.routine.progressionMd).toContain("Semanas 7-8");
    expect(json).not.toHaveProperty("blocks");
  });

  it("holds the standard notation of the sheet it comes from (weeks 1-2, day 3)", () => {
    const day = plan.days.find((d) => d.weekFrom === 1 && d.dayIndex === 3)!;
    const rows = day.exercises.map((row) => {
      const parsed = dayExerciseInput(row, (name) => (name === "Extensión en prensa" ? ID_A : ID_B));
      return [row.exercise, row.setsScheme, parsed.restSeconds, parsed.restSecondsMax];
    });
    expect(rows[0]).toEqual(["Extensión en prensa", "15×1 @peso de la máquina + 10×3", 120, 300]);
    expect(day.exercises.map((r) => r.goalTag)).toEqual(["strength", "hypertrophy", "hypertrophy", "hypertrophy", "hypertrophy", undefined]);
    expect(day.exercises.at(-1)).toMatchObject({ exercise: "Caminata en caminadora", setsScheme: "20-30min", notesMd: "Opcional." });
  });

  it("keeps the superset rests, the alternative and the review flags", () => {
    const day1 = plan.days.find((d) => d.weekFrom === 1 && d.dayIndex === 1)!;
    const [stepUp, side] = day1.exercises.slice(2, 4);
    expect([stepUp?.supersetGroup, side?.supersetGroup]).toEqual(["A", "A"]);
    expect([stepUp?.restSeconds, side?.restSeconds]).toEqual(["30", "120"]);
    expect(side?.requiresReview).toBe(true);
    const press = plan.days.find((d) => d.weekFrom === 1 && d.dayIndex === 2)!.exercises[0]!;
    expect(press).toMatchObject({ exercise: "Press militar con barra", alternative: "Press militar en máquina" });
    expect(formatSetsScheme(dayExerciseInput(press, (name) => (name === press.exercise ? ID_A : ID_B)).setsScheme)).toBe("10-15×4");
  });

  it("carries a second intensity, like RIR 2 / RPE 7-8", () => {
    const row = { exercise: "Extensión en prensa", setsScheme: "8-10×3", intensityType: "rir", intensityValue: "2", secondIntensityType: "rpe", secondIntensityValue: "7", secondIntensityValueMax: "8" };
    const raw = json as Raw;
    const parsedRow = parseRoutinePlan({ ...raw, days: [{ ...raw.days[0], exercises: [row] }] }).days[0]?.exercises[0];
    if (!parsedRow) throw new Error("The plan lost its row.");
    expect(dayExerciseInput(parsedRow, () => ID_A)).toMatchObject({ intensityType: "rir", intensityValue: 2, secondIntensityType: "rpe", secondIntensityValue: 7, secondIntensityValueMax: 8 });
  });

  it("carries the side mark of the reps", () => {
    const raw = json as Raw;
    const row = { exercise: "Extensión en prensa", setsScheme: "10×3", perSide: "leg" };
    const parsedRow = parseRoutinePlan({ ...raw, days: [{ ...raw.days[0], exercises: [row] }] }).days[0]?.exercises[0];
    if (!parsedRow) throw new Error("The plan lost its row.");
    expect(dayExerciseInput(parsedRow, () => ID_A)).toMatchObject({ perSide: "leg" });
  });

  it("is neutral: no personal data, log template or video-review instruction left", () => {
    const text = JSON.stringify(json);
    expect(text).not.toMatch(/\b(lau|whatsapp|pilates|plantilla)\b/i);
    expect(text).not.toMatch(/ENVIAR VIDEO|MANDAR VIDEO/i);
  });
});

describe("parseRoutinePlan refuses", () => {
  it("an exercise name the plan does not list", () => {
    expect(() => parseRoutinePlan(broken((p) => { row(p, 0, 0).exercise = "Hip thrust desconocido"; }))).toThrow(/Unknown exercise/);
    expect(() => parseRoutinePlan(broken((p) => { row(p, 0, 0).alternative = "Nada"; }))).toThrow(/Unknown exercise/);
  });

  it("a repeated (weekFrom, dayIndex)", () => {
    expect(() => parseRoutinePlan(broken((p) => { day(p, 1).weekFrom = 1; day(p, 1).dayIndex = 1; }))).toThrow(/Repeated day/);
  });

  it("a day outside the routine weeks", () => {
    expect(() => parseRoutinePlan(broken((p) => { day(p, 0).weekTo = 9; }))).toThrow(/Invalid day/);
  });

  it("a row the CMS notation refuses", () => {
    expect(() => parseRoutinePlan(broken((p) => { row(p, 0, 0).setsScheme = "muchas"; }))).toThrow(/Invalid exercise row/);
    expect(() => parseRoutinePlan(broken((p) => { row(p, 0, 0).intensityType = "rpe"; row(p, 0, 0).intensityValue = 11; }))).toThrow(/Invalid exercise row/);
  });

  it("an invalid routine", () => {
    expect(() => parseRoutinePlan(broken((p) => { p.routine.level = "pro"; }))).toThrow(/Invalid routine/);
  });

  it.each(["Lau", "WhatsApp", "pilates", "tu plantilla de registro"])("personal data (%s)", (word) => {
    expect(() => parseRoutinePlan(broken((p) => { row(p, 3, 0).notesMd = `Escribe a ${word}.`; }))).toThrow(/Personal data/);
  });

  it("an exercise listed twice", () => {
    expect(() => parseRoutinePlan(broken((p) => { p.exercises.push(p.exercises[0]!.toUpperCase()); }))).toThrow(/Repeated exercise/);
  });
});

// Type check only: the plan type is what the seed script consumes.
const _plan: RoutinePlan = plan;
void _plan;

describe("the home week-1 routine of Sistema de Fuerza Progresiva (odd/tasks/e27-strength-launch.md S9)", () => {
  const strengthJson: unknown = JSON.parse(readFileSync(new URL("./rutina-fuerza-casa-semana-1.json", import.meta.url), "utf8"));
  const strength = parseRoutinePlan(strengthJson);
  const rows = (index: number) => strength.days[index]!.exercises;

  it("is the published home routine for every level, 8 weeks, mapped to block 1 at offset 0", () => {
    expect(strength.programSlug).toBe("sistema-fuerza-progresiva");
    expect(strength.routine).toMatchObject({ title: "Casa · Semana 1", environment: "home", level: null, coverWeeks: 8, isPublished: true });
    expect(strength.blocks).toEqual([{ position: 1, weekOffset: 0 }]);
  });

  it("has days 1 to 4 of week 1 only, with the PDF's names and exercise counts", () => {
    expect(strength.days.map((d) => [d.weekFrom, d.weekTo, d.dayIndex, d.title, d.exercises.length])).toEqual([
      [1, 1, 1, "Tren inferior", 5],
      [1, 1, 2, "Tren superior y core", 5],
      [1, 1, 3, "Tren inferior", 4],
      [1, 1, 4, "Tren superior y core", 6],
    ]);
  });

  it("parses every row through the CMS parser: sets, ranges, per side, rest, tempo and both intensities", () => {
    const ids = new Map(strength.exercises.map((name, i) => [name.trim().toLocaleLowerCase("es"), `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`]));
    const idOf = (name: string) => ids.get(name.trim().toLocaleLowerCase("es"))!;
    const parsed = strength.days.flatMap((d) => d.exercises.map((r) => dayExerciseInput(r, idOf)));
    expect(parsed).toHaveLength(20);
    expect(formatSetsScheme(parsed[0]!.setsScheme)).toBe("8-10×4");
    expect(parsed[0]).toMatchObject({ restSeconds: 90, restSecondsMax: 120, tempo: "3-1-1-0", intensityType: "rir", intensityValue: 2, secondIntensityType: "rpe", secondIntensityValue: 7, secondIntensityValueMax: 8 });
    expect(parsed[1]).toMatchObject({ intensityValue: 2, intensityValueMax: 3, secondIntensityValue: 7 });
    expect(parsed[3]).toMatchObject({ perSide: "leg" });
    expect(parsed[4]).toMatchObject({ restSeconds: 45, restSecondsMax: 60 });
    expect(parsed[9]).toMatchObject({ perSide: "side", supersetGroup: "A" });
  });

  it("keeps the supersets: A on days 2-4, B only on day 4 (the PDF lists B2 alone)", () => {
    const groups = strength.days.map((d) => d.exercises.map((r) => r.supersetGroup ?? "-").join(""));
    expect(groups).toEqual(["-----", "---AA", "--AA", "--AAB-"]);
    expect(rows(3)[4]).toMatchObject({ exercise: "Press francés con mancuerna", supersetGroup: "B" });
    expect(rows(3)[5]).toMatchObject({ exercise: "Escaladores cruzados" });
    expect(rows(3)[5]).not.toHaveProperty("supersetGroup");
  });

  it("writes the 20 reps of the cross climbers as in the PDF and drops the A1/B2 prefixes", () => {
    expect(rows(3)[5]!.notesMd).toContain("20 repeticiones en total (10 por lado)");
    expect(strength.exercises.some((name) => /^[AB]\d\./.test(name))).toBe(false);
    expect(strength.exercises).toHaveLength(20);
  });
});
