"use server";

import { revalidatePath } from "next/cache";

import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { finishSession, logSet } from "../application/log-set";
import { accessToday } from "../domain/today";
import type { SetValues } from "../domain/workout";
import { createSupabaseWorkoutRepository } from "../infrastructure/supabase-workout-repository";

// Server actions of the Today screen (odd/tasks/e5-workout-session.md S3): the student client
// under her own session, never the service role; RLS is the last word on whose rows these are.

export type SaveSetInput = {
  dayId: string;
  sessionClientId: string;
  dayExerciseId: string;
  setIndex: number;
  clientId: string;
  values: SetValues;
};
export type SaveSetOutcome = { status: "saved" } | { status: "error"; message: string };
export type FinishInput = { dayId: string; sessionClientId: string };
export type FinishOutcome = { status: "finished" } | { status: "error"; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIGNED_OUT = "Tu sesión terminó. Vuelve a entrar para continuar.";
const UNAVAILABLE = "No pudimos guardar. Inténtalo de nuevo en un momento.";

function number(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}

export async function saveSetAction(input: SaveSetInput): Promise<SaveSetOutcome> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { status: "error", message: SIGNED_OUT };
  const values = input?.values;
  if (!UUID.test(String(input?.dayId)) || !UUID.test(String(input?.sessionClientId)) || !UUID.test(String(input?.dayExerciseId)) || !UUID.test(String(input?.clientId))) {
    return { status: "error", message: "Revisa los datos de la serie." };
  }
  const result = await logSet(createSupabaseWorkoutRepository(supabase), {
    userId: data.user.id,
    today: accessToday(),
    dayId: input.dayId,
    sessionClientId: input.sessionClientId,
    dayExerciseId: input.dayExerciseId,
    setIndex: Number(input.setIndex),
    clientId: input.clientId,
    values: { weightKg: number(values?.weightKg), reps: number(values?.reps), durationS: number(values?.durationS), rpe: number(values?.rpe) },
  });
  switch (result.status) {
    case "saved":
      return { status: "saved" };
    case "invalid":
      return { status: "error", message: "Revisa los datos de la serie." };
    case "no_workout":
      return { status: "error", message: "No encontramos tu entrenamiento de hoy. Recarga la página." };
    case "unavailable":
      return { status: "error", message: UNAVAILABLE };
  }
}

export async function finishSessionAction(input: FinishInput): Promise<FinishOutcome> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { status: "error", message: SIGNED_OUT };
  if (!UUID.test(String(input?.dayId)) || !UUID.test(String(input?.sessionClientId))) return { status: "error", message: "No pudimos terminar el entrenamiento." };
  const result = await finishSession(createSupabaseWorkoutRepository(supabase), {
    userId: data.user.id,
    today: accessToday(),
    dayId: input.dayId,
    sessionClientId: input.sessionClientId,
  });
  switch (result.status) {
    case "finished":
      // The day becomes completed and the next one "hoy".
      revalidatePath("/app");
      return { status: "finished" };
    case "no_workout":
      return { status: "error", message: "No encontramos tu entrenamiento de hoy. Recarga la página." };
    case "unavailable":
      return { status: "error", message: UNAVAILABLE };
  }
}
