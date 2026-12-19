// Progression engine (docs/technical-spec.md §6, odd/tasks/e6-progression.md). Pure: it only
// suggests one action per exercise and never changes the prescription. `null` means no suggestion.

import type { SetGroup } from "@/features/program/domain/day-exercise";
import type { ProgressionRule } from "@/features/program/domain/program";
import { planSets } from "@/features/workout-session/domain/plan-sets";
import { loadIncrease } from "./load-step";

export type ProgressionAction = "hold" | "add_reps" | "add_load" | "add_set" | "improve_tempo";
export type SuggestionUnit = "reps" | "seconds" | "kg" | "sets";
export type Suggestion = { action: ProgressionAction; amount?: number; unit?: SuggestionUnit; reason: string };

export type BlockRule = {
  position: number; // 1..the program's block count
  rpeMin: number | null;
  rpeMax: number | null;
  rirTarget: number | null;
  progressionRule: ProgressionRule;
  fatigueGate: number | null; // null = no gate
};

// One logged set; any field can be missing because logging is offline-first and partial.
export type LoggedSet = { weightKg: number | null; reps: number | null; durationS: number | null; rpe: number | null };
export type ExerciseSession = { sets: LoggedSet[] };

export type ProgressionInput = {
  block: BlockRule;
  blockCount: number; // blocks of the program: its last one is the deload week
  weekInBlock: number; // 1-4, or 1-8 in an 8-week block
  setsScheme: SetGroup[];
  history: ExerciseSession[]; // completed sessions of this exercise, most recent first (last 2 are used)
  latestFatigue: number | null;
};

const TIME_STEP_SECONDS = 5;

// What the last session says about the prescription, computed once and shared by every rule.
// The rules below are shaped on 4 weeks. A longer block (8 weeks) repeats them in 4-week cycles, so
// weeks 5-8 behave as weeks 1-4 (odd/tasks/e24-block-length.md S8).
const CYCLE_WEEKS = 4;
const cycleWeek = (weekInBlock: number): number => ((weekInBlock - 1) % CYCLE_WEEKS) + 1;

type Context = {
  block: BlockRule;
  blockCount: number;
  week: number;
  repBased: boolean;
  allAtTop: boolean;
  gapToTop: number; // smallest distance to the top among the logged sets; Infinity when unknown
  weightKg: number | null; // latest logged working weight, null for bodyweight
  rpe: number | null; // average RPE of the last session, null when none logged
};

const measureOf = (set: LoggedSet, repBased: boolean): number | null => (repBased ? set.reps : set.durationS);

// Top of each planned set in the logged unit (seconds for minutes groups); null for "max".
function topsOf(scheme: SetGroup[]): (number | null)[] {
  return planSets(scheme).map((planned) => {
    if (planned.target === null) return null;
    return Number(planned.target.split("-").pop());
  });
}

function buildContext(input: ProgressionInput): Context | null {
  const sessions = input.history.filter((session) => session.sets.length > 0).slice(0, 2);
  const last = sessions[0];
  if (!last) return null;
  const planned = planSets(input.setsScheme);
  const repBased = (planned[0]?.unit ?? "reps") === "reps";
  const tops = topsOf(input.setsScheme);
  const measures = tops.map((_, i) => {
    const set = last.sets[i];
    return set ? measureOf(set, repBased) : null;
  });
  const allAtTop = tops.length > 0 && tops.every((top, i) => top !== null && (measures[i] ?? -1) >= top);
  const gaps = tops.flatMap((top, i) => (top !== null && measures[i] !== null ? [top - (measures[i] as number)] : []));
  const weights = sessions.map((session) => Math.max(0, ...session.sets.map((set) => set.weightKg ?? 0))).filter((w) => w > 0);
  const rpes = last.sets.flatMap((set) => (set.rpe === null ? [] : [set.rpe]));
  return {
    block: input.block,
    blockCount: input.blockCount,
    week: cycleWeek(input.weekInBlock),
    repBased,
    allAtTop,
    gapToTop: gaps.length > 0 ? Math.max(1, Math.min(...gaps)) : Number.POSITIVE_INFINITY,
    weightKg: weights[0] ?? null,
    rpe: rpes.length > 0 ? rpes.reduce((a, b) => a + b, 0) / rpes.length : null,
  };
}

const prefix = (ctx: Context) => `Bloque ${ctx.block.position}:`;
const hold = (reason: string): Suggestion => ({ action: "hold", reason });

function addReps(ctx: Context, wanted: number, reason: string): Suggestion {
  if (!ctx.repBased) {
    const seconds = Math.min(TIME_STEP_SECONDS, ctx.gapToTop);
    return { action: "add_reps", amount: seconds, unit: "seconds", reason: `${reason} Suma ${seconds} segundos por serie.` };
  }
  const reps = Math.min(wanted, ctx.gapToTop);
  return { action: "add_reps", amount: reps, unit: "reps", reason: `${reason} Suma ${reps} ${reps === 1 ? "repetición" : "repeticiones"} por serie.` };
}

function addSet(reason: string): Suggestion {
  return { action: "add_set", amount: 1, unit: "sets", reason: `${reason} Suma 1 serie.` };
}

function addLoad(weightKg: number, reason: string): Suggestion {
  const amount = loadIncrease(weightKg);
  return { action: "add_load", amount, unit: "kg", reason: `${reason} Sube la carga a ${weightKg + amount} kg.` };
}

const canAddLoad = (ctx: Context): ctx is Context & { weightKg: number } => ctx.repBased && ctx.weightKg !== null;

// Bodyweight or timed work has no load to raise: progress by reps, or by a set once at the top.
function volumeStep(ctx: Context, reason: string): Suggestion {
  return ctx.allAtTop ? addSet(reason) : addReps(ctx, 1, reason);
}

function loadOrVolume(ctx: Context, reason: string): Suggestion {
  return canAddLoad(ctx) ? addLoad(ctx.weightKg, reason) : volumeStep(ctx, reason);
}

// Reps first; load only when every set reached the top of the range.
function singleVariable(ctx: Context, rule: string): Suggestion {
  if (ctx.allAtTop) return loadOrVolume(ctx, `${prefix(ctx)} llegaste al tope del rango en todas las series${rule}.`);
  return addReps(ctx, 1, `${prefix(ctx)} acércate al tope del rango${rule}.`);
}

function techniqueFirst(ctx: Context): Suggestion {
  if (ctx.week <= 2 && !ctx.allAtTop) {
    return hold(`${prefix(ctx)} semanas 1 y 2 son para aprender la técnica: mantén la carga hasta completar todas las series en el tope del rango.`);
  }
  return singleVariable(ctx, "");
}

function weeklyWave(ctx: Context): Suggestion {
  const wave = `${prefix(ctx)} semana ${ctx.week} de la ola:`;
  if (ctx.week === 1) return { action: "improve_tempo", reason: `${wave} controla el tempo, sin cambiar carga ni repeticiones.` };
  if (ctx.week === 2) {
    return ctx.allAtTop ? loadOrVolume(ctx, `${wave} ya estás en el tope del rango.`) : addReps(ctx, 2, `${wave} suma repeticiones.`);
  }
  if (ctx.week === 3) return loadOrVolume(ctx, `${wave} toca subir la carga.`);
  return hold(`${wave} consolida lo avanzado, mantén carga y repeticiones.`);
}

function volumePriority(ctx: Context): Suggestion {
  const why = `${prefix(ctx)} prioriza el volumen sobre la carga.`;
  return ctx.allAtTop ? addSet(why) : addReps(ctx, 2, why);
}

// Deload never increases. The program's last block keeps the action as `hold` and asks, in the reason, to cut volume.
function deload(ctx: Context): Suggestion {
  if (ctx.block.position === ctx.blockCount) {
    return hold(`${prefix(ctx)} semana de descarga: mantén la carga y reduce el volumen (una serie menos por ejercicio).`);
  }
  return hold(`${prefix(ctx)} bloque de descarga: mantén carga y volumen, no progreses.`);
}

function fatigueHold(ctx: Context, latestFatigue: number | null): Suggestion | null {
  const gate = ctx.block.fatigueGate;
  if (gate === null || latestFatigue === null || latestFatigue <= gate) return null;
  return hold(`${prefix(ctx)} si tu fatiga supera ${gate}/10, no progreses esta semana.`);
}

function effortHold(ctx: Context): Suggestion | null {
  const ceiling = ctx.block.rpeMax;
  if (ceiling === null || ctx.rpe === null || ctx.rpe <= ceiling) return null;
  return hold(`${prefix(ctx)} tu RPE promedio (${Math.round(ctx.rpe * 10) / 10}) superó el máximo del bloque (${ceiling}): mantén esta semana.`);
}

function byRule(ctx: Context): Suggestion {
  switch (ctx.block.progressionRule) {
    case "technique_first":
      return techniqueFirst(ctx);
    case "weekly_wave":
      return weeklyWave(ctx);
    case "volume_priority":
      return volumePriority(ctx);
    case "deload":
      return deload(ctx);
    case "load_priority":
      return singleVariable(ctx, ", la carga manda en este bloque");
    case "single_variable":
    case "fatigue_gate":
      return singleVariable(ctx, ": elige una sola variable");
  }
}

// Order: fatigue gate (on top of every rule), then the effort ceiling, then the block's rule.
export function suggestProgression(input: ProgressionInput): Suggestion | null {
  const ctx = buildContext(input);
  if (!ctx) return null;
  return fatigueHold(ctx, input.latestFatigue) ?? effortHold(ctx) ?? byRule(ctx);
}
