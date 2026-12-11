"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { deleteExercise, saveExercise, setExerciseLibraryCategories } from "@/features/program/application/edit-exercise";

import { DELETE_MESSAGES, type FormState, toFormState } from "./form-state";
import { EXERCISES_PATH, isUuid, staffContentRepository } from "./staff-content";

// Server Actions for the exercise catalog (docs/technical-spec.md §7). Same rules as
// program-actions: each one checks the staff role first and accepts only uuid ids.

const FIELDS = ["name", "cuesMd", "muscleGroups", "equipment"] as const;
const GONE: FormState = { status: "error", message: "Ya no existe: alguien más lo borró. Recarga la página." };

export async function saveExerciseAction(exerciseId: string | null, _previous: FormState, formData: FormData): Promise<FormState> {
  const repository = await staffContentRepository();
  if (exerciseId !== null && !isUuid(exerciseId)) return GONE;
  const values: Record<string, string> = {};
  for (const field of FIELDS) {
    const value = formData.get(field);
    values[field] = typeof value === "string" ? value : "";
  }
  // One entry per checked library category; they come back to the form joined by commas.
  const categoryIds = formData.getAll("libraryCategoryIds").filter((id): id is string => typeof id === "string");
  values.libraryCategoryIds = categoryIds.join(",");
  const result = await saveExercise(repository, values, exerciseId ?? undefined);
  if (result.status === "saved") {
    const linked = await setExerciseLibraryCategories(repository, result.id, categoryIds);
    if (linked.status !== "saved") {
      const message =
        linked.status === "invalid" ? "Revisa las categorías elegidas." : "El ejercicio se guardó, pero no pudimos guardar sus categorías. Intenta de nuevo.";
      return { status: "error", message, fieldErrors: linked.status === "invalid" ? { libraryCategoryIds: message } : undefined, values };
    }
    revalidatePath(EXERCISES_PATH, "layout");
    if (exerciseId === null) redirect(`${EXERCISES_PATH}/${result.id}`);
  }
  return toFormState(result, values, "exercise");
}

export async function deleteExerciseAction(exerciseId: string): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(exerciseId)) return GONE;
  const result = await deleteExercise(repository, exerciseId);
  if (result.status === "in_use") return { status: "error", message: "No se puede borrar: lo usan días de rutina." };
  if (result.status !== "deleted") return { status: "error", message: DELETE_MESSAGES[result.status] };
  revalidatePath(EXERCISES_PATH, "layout");
  redirect(EXERCISES_PATH);
}
