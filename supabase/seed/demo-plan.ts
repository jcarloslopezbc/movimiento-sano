// Demo plan for staging (odd/tasks/e10-demo-content.md S2-S5). Pure: builds the "Mujer Fuerte"
// program from mujer-fuerte-gym.json and the Wix day order; seed-demo.ts does the I/O.
//
// 8 weeks = 2 blocks of 4 weeks. Every week has the 5 Wix days. The home version is the day video
// only; the gym version has the PDF's exercises on days 1, 2, 4 and 5 (one row per week pair) and
// the pilates day as video only. Both versions exist for every level, so a student sees the
// program whatever level she picks in onboarding.

import { readFileSync } from "node:fs";

import type { BlockInput, ProgramInput, WeekInput } from "../../src/features/program/domain/program.ts";
import type { DayInput, TemplateInput } from "../../src/features/program/domain/routine.ts";
import { TRAINING_LEVELS } from "../../src/features/program/domain/routine.ts";
import type { OfferInput } from "../../src/features/program/domain/sale.ts";
import { parseRoutinePlan, type PlanRow } from "./routine-plan.ts";

export type DemoDay = DayInput & { exercises: PlanRow[] };
export type DemoRoutine = { template: TemplateInput; days: DemoDay[] };
export type DemoBlock = { block: BlockInput; weeks: WeekInput[]; weekOffset: number };
export type DemoPlan = {
  program: ProgramInput;
  blocks: DemoBlock[];
  // Catalog exercises the gym routine uses, in first-use order.
  exercises: string[];
  routines: DemoRoutine[];
  offer: OfferInput;
  welcomeMd: string;
  equipment: Array<{ name: string; url: string }>;
};

const WEEKS = 8;

// The Wix program's days, in its order.
const WIX_DAYS = ["Tren inferior", "Tren superior + cardio", "Core pilates", "Tren inferior", "Tren superior + cardio"];
const PILATES_DAY = 3;

const LEVEL_NAMES: Record<(typeof TRAINING_LEVELS)[number], string> = { basic: "básico", intermediate: "intermedio", advanced: "avanzado" };

// Children before parents; accounts (auth users, profiles), onboarding answers, the habit list, the
// video library and the settings are kept (S1).
export const WIPE_TABLES = [
  "set_logs",
  "workout_sessions",
  "alerts",
  "check_ins",
  "habit_checks",
  "technique_reviews",
  "payments",
  "enrollments",
  "programs",
  "exercises",
];

const WEEK_FOCUS = [
  "Técnica y cargas moderadas (RPE 7-8).",
  "Técnica y cargas moderadas (RPE 7-8).",
  "Incremento de cargas (5-10 %) si la técnica es correcta (RPE 7.5-8).",
  "Incremento de cargas (5-10 %) si la técnica es correcta (RPE 7.5-8).",
  "Reducción de repeticiones e incremento de carga (RPE 8-9).",
  "Reducción de repeticiones e incremento de carga (RPE 8-9).",
  "Mayor intensidad, cerca del fallo muscular en las últimas repeticiones (RPE 9-10).",
  "Mayor intensidad, cerca del fallo muscular en las últimas repeticiones (RPE 9-10).",
];

const WELCOME_MD = `¡Bienvenida a Mujer Fuerte! Son 8 semanas de entrenamiento: cuatro días de fuerza (dos de tren inferior y dos de tren superior) y un día de core pilates.

Cada día tiene su video para seguirlo en casa. Si entrenas en el gimnasio, cambia a la versión con máquinas: ahí están tus ejercicios con repeticiones, descansos y RPE.

¿Por qué 8 semanas? Porque hay que darle un tiempo adecuado a la progresión: no se trata de mantener las mismas cargas, sino de avanzar en cada ejercicio. Calienta siempre antes de empezar a cargar.

¡Disfruta mucho, tú puedes hacerlo!`;

function block(position: number, title: string, rpeMin: number, rpeMax: number, goalMd: string): BlockInput {
  return {
    position,
    title,
    quote: null,
    goalMd,
    guidelinesMd: null,
    rpeMin,
    rpeMax,
    rirTarget: null,
    fatigueGate: null,
    progressionRule: position === 1 ? "technique_first" : "load_priority",
  };
}

export function buildDemoPlan(gymJson: unknown = JSON.parse(readFileSync(new URL("./mujer-fuerte-gym.json", import.meta.url), "utf8"))): DemoPlan {
  const gym = parseRoutinePlan(gymJson);
  if (gym.routine.coverWeeks !== WEEKS) throw new Error(`The gym routine must cover ${WEEKS} weeks.`);

  const homeDays: DemoDay[] = [];
  for (let week = 1; week <= WEEKS; week += 1) {
    WIX_DAYS.forEach((title, i) => homeDays.push({ weekFrom: week, weekTo: week, dayIndex: i + 1, title, exercises: [] }));
  }
  const pairs = [...new Set(gym.days.map((d) => `${d.weekFrom}-${d.weekTo}`))].map((pair) => pair.split("-").map(Number) as [number, number]);
  const gymDays: DemoDay[] = [
    ...gym.days,
    ...pairs.map(([weekFrom, weekTo]) => ({ weekFrom, weekTo, dayIndex: PILATES_DAY, title: WIX_DAYS[PILATES_DAY - 1]!, exercises: [] })),
  ].sort((a, b) => a.weekFrom - b.weekFrom || a.dayIndex - b.dayIndex);

  const routines = TRAINING_LEVELS.flatMap((level): DemoRoutine[] => [
    { template: { environment: "home", level, title: `Casa (8 semanas) · ${LEVEL_NAMES[level]}`, coverWeeks: WEEKS, progressionMd: null }, days: homeDays },
    { template: { ...gym.routine, level, title: `${gym.routine.title} · ${LEVEL_NAMES[level]}` }, days: gymDays },
  ]);

  const weeks = (from: number): WeekInput[] => [1, 2, 3, 4].map((position) => ({ position, focusMd: WEEK_FOCUS[from + position - 2]! }));
  return {
    program: { slug: gym.programSlug, title: "Mujer Fuerte", kind: "mujer_fuerte", durationWeeks: WEEKS, isPublished: true, monthsPerPeriod: 2 },
    blocks: [
      { block: block(1, "Semanas 1 a 4", 7, 8, "Técnica primero y después incremento de cargas."), weeks: weeks(1), weekOffset: 0 },
      { block: block(2, "Semanas 5 a 8", 8, 10, "Menos repeticiones, más carga y más intensidad."), weeks: weeks(5), weekOffset: 4 },
    ],
    exercises: gym.exercises,
    routines,
    // Placeholder price for the demo: the coach sets the real one in the CMS (S5).
    offer: { title: "Programa completo (8 semanas)", periods: null, priceMxn: 1500, accessMonths: 2, isActive: true },
    welcomeMd: WELCOME_MD,
    equipment: [
      { name: "Aro de pilates", url: "https://amzn.to/40mD3wv" },
      { name: "Ligas de resistencia de tela", url: "https://amzn.to/4jL7vrR" },
      { name: "Ligas de resistencia de plástico", url: "https://amzn.to/4gph8t2" },
    ],
  };
}

// `count` ids drawn from `pool` at random: without repeats until the pool runs out, then again.
export function pickVideos(pool: readonly string[], count: number, random: () => number): string[] {
  if (pool.length === 0) throw new Error("No ready videos in the Bunny library.");
  const picked: string[] = [];
  let bag: string[] = [];
  while (picked.length < count) {
    if (bag.length === 0) bag = [...pool];
    const [id] = bag.splice(Math.floor(random() * bag.length), 1);
    picked.push(id!);
  }
  return picked;
}
