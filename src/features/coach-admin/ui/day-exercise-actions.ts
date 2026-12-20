"use server";

import { revalidatePath } from "next/cache";

import { deleteDayExercise, moveDayExercise, saveDayExercise } from "@/features/program/application/edit-day-exercise";

import { DELETE_MESSAGES, type FormState, MOVE_MESSAGES, toFormState } from "./form-state";
import { isUuid, PROGRAMS_PATH, staffContentRepository } from "./staff-content";

// Server Actions for the exercises of a routine day (docs/technical-spec.md §7). Same rules as
// program-actions: each one checks the staff role first and accepts only uuid ids.

const FIELDS = [
  "exerciseId",
  "alternativeExerciseId",
  "setsScheme",
  "restSeconds",
  "restSecondsMax",
  "tempo",
  "intensityType",
  "intensityValue",
  "intensityValueMax",
  "secondIntensityType",
  "secondIntensityValue",
  "secondIntensityValueMax",
  "perSide",
  "goalTag",
  "supersetGroup",
  "requiresReview",
  "notesMd",
] as const;
const GONE: FormState = { status: "error", message: "Ya no existe: alguien más lo borró. Recarga la página." };
// A day holds a handful of exercises; a longer list is not one the screen showed.
const MAX_DAY_EXERCISES = 100;

export async function saveDayExerciseAction(
  templateId: string,
  dayId: string,
  rowId: string | null,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(templateId) || !isUuid(dayId) || (rowId !== null && !isUuid(rowId))) return GONE;
  const values: Record<string, string> = {};
  for (const field of FIELDS) {
    const value = formData.get(field);
    values[field] = typeof value === "string" ? value : "";
  }
  const result = await saveDayExercise(repository, templateId, dayId, values, rowId ?? undefined);
  if (result.status === "not_found") {
    return { status: "error", message: "El día o el ejercicio del catálogo ya no existe. Recarga la página.", values };
  }
  if (result.status === "saved") {
    revalidatePath(PROGRAMS_PATH, "layout");
    // A new exercise leaves the form empty for the next one.
    if (rowId === null) return { status: "saved", message: "Ejercicio agregado." };
  }
  return toFormState(result, values, "dayExercise");
}

export async function deleteDayExerciseAction(dayId: string, rowId: string): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(dayId) || !isUuid(rowId)) return GONE;
  const result = await deleteDayExercise(repository, dayId, rowId);
  if (result.status !== "deleted") return { status: "error", message: DELETE_MESSAGES[result.status] };
  revalidatePath(PROGRAMS_PATH, "layout");
  return { status: "saved", message: "Ejercicio quitado." };
}

export async function moveDayExerciseAction(dayId: string, rowId: string, toIndex: number, seenOrder: string[]): Promise<FormState> {
  const repository = await staffContentRepository();
  const validOrder = Array.isArray(seenOrder) && seenOrder.length <= MAX_DAY_EXERCISES && seenOrder.every(isUuid);
  if (!isUuid(dayId) || !isUuid(rowId) || !Number.isInteger(toIndex) || !validOrder) return GONE;
  const result = await moveDayExercise(repository, dayId, rowId, toIndex, seenOrder);
  if (result.status !== "moved") {
    const message = result.status === "unavailable" ? "No pudimos mover el ejercicio. Intenta de nuevo en un momento." : MOVE_MESSAGES[result.status];
    return { status: "error", message };
  }
  revalidatePath(PROGRAMS_PATH, "layout");
  return { status: "saved", message: "Orden guardado." };
}
