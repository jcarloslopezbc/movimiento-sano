import { describe, expect, it } from "vitest";
import type { SetGroup } from "@/features/program/domain/day-exercise";
import type { ProgressionRule } from "@/features/program/domain/program";
import { loadIncrease } from "./load-step";
import { type LoggedSet, type ProgressionInput, suggestProgression } from "./progression";

const REPS_8_12: SetGroup[] = [{ count: 3, unit: "reps", amount: 8, amountMax: 12 }];

function set(reps: number | null, weightKg: number | null = 40, rpe: number | null = 8): LoggedSet {
  return { weightKg, reps, durationS: null, rpe };
}

function input(over: Partial<ProgressionInput> & { rule?: ProgressionRule; position?: number } = {}): ProgressionInput {
  const { rule = "load_priority", position = 7, ...rest } = over;
  return {
    block: { position, rpeMin: 7, rpeMax: 9, rirTarget: 2, progressionRule: rule, fatigueGate: null },
    blockCount: 12,
    weekInBlock: 1,
    setsScheme: REPS_8_12,
    history: [{ sets: [set(12), set(12), set(12)] }],
    latestFatigue: null,
    ...rest,
  };
}

const partial = { sets: [set(12), set(10), set(null, null, null)] };

describe("no history (S5)", () => {
  it("returns null without sessions", () => {
    expect(suggestProgression(input({ history: [] }))).toBeNull();
  });
  it("returns null when the sessions have no logged sets", () => {
    expect(suggestProgression(input({ history: [{ sets: [] }] }))).toBeNull();
  });
});

describe("fatigue gate (S2)", () => {
  const gated = (fatigue: number | null, gate: number | null, rule: ProgressionRule = "load_priority") =>
    suggestProgression(input({ rule, position: 4, latestFatigue: fatigue, block: { position: 4, rpeMin: 7, rpeMax: 9, rirTarget: 2, progressionRule: rule, fatigueGate: gate } }));

  it("holds when fatigue is above the gate and cites the block", () => {
    expect(gated(9, 8)).toEqual({ action: "hold", reason: "Bloque 4: si tu fatiga supera 8/10, no progreses esta semana." });
  });
  it("overrides every rule", () => {
    for (const rule of ["single_variable", "fatigue_gate", "technique_first", "weekly_wave", "load_priority", "volume_priority"] as const) {
      expect(gated(10, 8, rule)?.action).toBe("hold");
    }
  });
  it("is strict: fatigue equal to the gate does not hold", () => {
    expect(gated(8, 8)?.action).toBe("add_load");
  });
  it("null gate means no gate", () => {
    expect(gated(10, null)?.action).toBe("add_load");
  });
  it("no fatigue reading means no gate", () => {
    expect(gated(null, 8)?.action).toBe("add_load");
  });
});

describe("load_priority", () => {
  it("adds load when every set is at the top of the range", () => {
    expect(suggestProgression(input())).toEqual({
      action: "add_load",
      amount: 2.5,
      unit: "kg",
      reason: "Bloque 7: llegaste al tope del rango en todas las series, la carga manda en este bloque. Sube la carga a 42.5 kg.",
    });
  });
  it("adds reps toward the top otherwise", () => {
    const out = suggestProgression(input({ history: [{ sets: [set(10), set(9), set(9)] }] }));
    expect(out).toMatchObject({ action: "add_reps", amount: 1, unit: "reps" });
    expect(out?.reason).toContain("Bloque 7");
  });
  it("treats a partial last session as not at the top", () => {
    expect(suggestProgression(input({ history: [partial] }))?.action).toBe("add_reps");
  });
  it("treats a last session with fewer sets than planned as not at the top", () => {
    expect(suggestProgression(input({ history: [{ sets: [set(12), set(12)] }] }))?.action).toBe("add_reps");
  });
  it("uses the second session for the weight when the last one has none", () => {
    const out = suggestProgression(input({ history: [{ sets: [set(12, null), set(12, null), set(12, null)] }, { sets: [set(12, 50)] }] }));
    expect(out).toMatchObject({ action: "add_load", amount: 2.5 });
  });
  it("holds when the last session went above the RPE ceiling", () => {
    const out = suggestProgression(input({ history: [{ sets: [set(12, 40, 10), set(12, 40, 10), set(12, 40, 10)] }] }));
    expect(out?.action).toBe("hold");
    expect(out?.reason).toContain("RPE");
  });
  it("ignores missing RPE", () => {
    expect(suggestProgression(input({ history: [{ sets: [set(12, 40, null), set(12, 40, null), set(12, 40, null)] }] }))?.action).toBe("add_load");
  });
});

describe("load rounding (S3)", () => {
  it("rounds to 1 kg below 20 kg with a minimum of one step", () => {
    expect(loadIncrease(10)).toBe(1);
    expect(loadIncrease(19)).toBe(1);
    expect(loadIncrease(19.5)).toBe(1);
  });
  it("rounds to 2.5 kg from 20 kg with a minimum of one step", () => {
    expect(loadIncrease(20)).toBe(2.5);
    expect(loadIncrease(40)).toBe(2.5);
  });
  it("scales with the load, always a multiple of the step", () => {
    expect(loadIncrease(120)).toBe(5);
    expect(loadIncrease(300) % 2.5).toBe(0);
    expect(loadIncrease(300)).toBeGreaterThan(0);
  });
  it("is reflected in the suggestion at the 19 kg and 20 kg boundary", () => {
    const at = (kg: number) => suggestProgression(input({ history: [{ sets: [set(12, kg), set(12, kg), set(12, kg)] }] }));
    expect(at(19)).toMatchObject({ action: "add_load", amount: 1 });
    expect(at(20)).toMatchObject({ action: "add_load", amount: 2.5 });
  });
});

describe("bodyweight and time-based sets", () => {
  it("never adds load without a logged weight; adds a set at the top of the range", () => {
    const out = suggestProgression(input({ history: [{ sets: [set(12, null), set(12, null), set(12, null)] }] }));
    expect(out).toMatchObject({ action: "add_set", amount: 1, unit: "sets" });
  });
  it("never adds load for 0 kg", () => {
    expect(suggestProgression(input({ history: [{ sets: [set(12, 0), set(12, 0), set(12, 0)] }] }))?.action).toBe("add_set");
  });
  it("adds reps without weight when below the top", () => {
    expect(suggestProgression(input({ history: [{ sets: [set(9, null), set(9, null), set(9, null)] }] }))?.action).toBe("add_reps");
  });
  it("progresses time-based sets in seconds", () => {
    const timed: SetGroup[] = [{ count: 2, unit: "seconds", amount: 30, amountMax: 45 }];
    const s = (d: number | null): LoggedSet => ({ weightKg: null, reps: null, durationS: d, rpe: null });
    expect(suggestProgression(input({ setsScheme: timed, history: [{ sets: [s(35), s(30)] }] }))).toMatchObject({ action: "add_reps", amount: 5, unit: "seconds" });
    expect(suggestProgression(input({ setsScheme: timed, history: [{ sets: [s(45), s(45)] }] }))?.action).toBe("add_set");
  });
  it("reads minutes groups in seconds", () => {
    const timed: SetGroup[] = [{ count: 1, unit: "minutes", amount: 1 }];
    const s = { weightKg: null, reps: null, durationS: 60, rpe: null };
    expect(suggestProgression(input({ setsScheme: timed, history: [{ sets: [s] }] }))?.action).toBe("add_set");
  });
  it("handles max reps without a target", () => {
    const max: SetGroup[] = [{ count: 2, unit: "reps", amount: "max" }];
    expect(suggestProgression(input({ setsScheme: max, history: [{ sets: [set(15, null), set(14, null)] }] }))?.action).toBe("add_reps");
  });
});

describe("single_variable", () => {
  it("proposes exactly one variable, reps first", () => {
    const out = suggestProgression(input({ rule: "single_variable", history: [{ sets: [set(10), set(10), set(10)] }] }));
    expect(out).toMatchObject({ action: "add_reps", amount: 1 });
    expect(out?.reason).toContain("una sola variable");
  });
  it("moves to load once reps are at the top", () => {
    expect(suggestProgression(input({ rule: "single_variable" }))?.action).toBe("add_load");
  });
  it("the fatigue_gate rule behaves like single_variable when below the gate", () => {
    expect(suggestProgression(input({ rule: "fatigue_gate", position: 4 }))?.action).toBe("add_load");
  });
});

describe("technique_first", () => {
  it("holds in weeks 1-2 of block 1 unless all sets are at the top", () => {
    const partialTop = input({ rule: "technique_first", position: 1, weekInBlock: 2, history: [{ sets: [set(10), set(12), set(12)] }] });
    expect(suggestProgression(partialTop)).toMatchObject({ action: "hold" });
    expect(suggestProgression(partialTop)?.reason).toContain("Bloque 1");
  });
  it("progresses in weeks 1-2 when all sets are at the top", () => {
    expect(suggestProgression(input({ rule: "technique_first", position: 1, weekInBlock: 1 }))?.action).toBe("add_load");
  });
  it("applies the same hold in block 2", () => {
    expect(suggestProgression(input({ rule: "technique_first", position: 2, weekInBlock: 1, history: [{ sets: [set(9), set(9), set(9)] }] }))?.action).toBe("hold");
  });
  it("holds again in weeks 5-6 of an 8-week block and adds reps in weeks 7-8", () => {
    const partial = [{ sets: [set(9), set(9), set(9)] }];
    expect(suggestProgression(input({ rule: "technique_first", position: 1, weekInBlock: 5, history: partial }))?.action).toBe("hold");
    expect(suggestProgression(input({ rule: "technique_first", position: 1, weekInBlock: 6, history: partial }))?.action).toBe("hold");
    expect(suggestProgression(input({ rule: "technique_first", position: 1, weekInBlock: 7, history: partial }))?.action).toBe("add_reps");
  });
  it("adds reps in weeks 3-4", () => {
    expect(suggestProgression(input({ rule: "technique_first", position: 1, weekInBlock: 3, history: [{ sets: [set(9), set(9), set(9)] }] }))?.action).toBe("add_reps");
  });
});

describe("weekly_wave", () => {
  const wave = (week: number, sets = [set(10), set(10), set(10)]) =>
    suggestProgression(input({ rule: "weekly_wave", position: 3, weekInBlock: week, history: [{ sets }] }));
  it("W1 improves tempo", () => {
    expect(wave(1)).toMatchObject({ action: "improve_tempo" });
    expect(wave(1)?.reason).toContain("Bloque 3");
  });
  it("W2 adds up to 2 reps, capped by the gap to the top", () => {
    expect(wave(2)).toMatchObject({ action: "add_reps", amount: 2 });
    expect(wave(2, [set(11), set(11), set(11)])).toMatchObject({ action: "add_reps", amount: 1 });
  });
  it("W2 moves to load when already at the top", () => {
    expect(wave(2, [set(12), set(12), set(12)])?.action).toBe("add_load");
  });
  it("W3 adds load", () => {
    expect(wave(3)).toMatchObject({ action: "add_load", amount: 2.5 });
  });
  it("W3 falls back to volume for bodyweight", () => {
    expect(wave(3, [set(10, null), set(10, null), set(10, null)])?.action).toBe("add_reps");
  });
  it("W4 consolidates", () => {
    expect(wave(4)?.action).toBe("hold");
  });
  // odd/tasks/e24-block-length.md S8: weeks 5-8 of an 8-week block repeat the 4-week wave.
  it("weeks 5-8 repeat the wave of weeks 1-4", () => {
    expect(wave(5)).toMatchObject({ action: "improve_tempo" });
    expect(wave(6)).toMatchObject({ action: "add_reps", amount: 2 });
    expect(wave(7)).toMatchObject({ action: "add_load", amount: 2.5 });
    expect(wave(8)?.action).toBe("hold");
    expect(wave(5)?.reason).toContain("semana 1 de la ola");
  });
});

describe("volume_priority", () => {
  const vol = (sets: LoggedSet[]) => suggestProgression(input({ rule: "volume_priority", position: 5, history: [{ sets }] }));
  it("adds reps while below the top, never load", () => {
    expect(vol([set(9), set(9), set(9)])).toMatchObject({ action: "add_reps", amount: 2 });
  });
  it("adds a set at the top of the range instead of load", () => {
    expect(vol([set(12), set(12), set(12)])).toMatchObject({ action: "add_set", amount: 1 });
  });
});

describe("deload", () => {
  it("never increases, in any week or state", () => {
    for (const week of [1, 2, 3, 4]) {
      expect(suggestProgression(input({ rule: "deload", position: 11, weekInBlock: week }))?.action).toBe("hold");
    }
  });
  it("the last block of a shorter program suggests reducing the volume in the reason", () => {
    const out = suggestProgression(input({ rule: "deload", position: 2, blockCount: 2 }));
    expect(out?.reason).toContain("Bloque 2");
    expect(out?.reason).toContain("reduce el volumen");
    expect(suggestProgression(input({ rule: "deload", position: 12, blockCount: 14 }))?.reason).not.toContain("reduce el volumen");
  });
  it("block 12 suggests reducing the volume in the reason", () => {
    const out = suggestProgression(input({ rule: "deload", position: 12 }));
    expect(out?.action).toBe("hold");
    expect(out?.reason).toContain("Bloque 12");
    expect(out?.reason).toContain("reduce el volumen");
  });
});
