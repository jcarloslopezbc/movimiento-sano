"use server";

import { revalidatePath } from "next/cache";

import { deleteLibraryCategory, moveLibraryCategory, saveLibraryCategory } from "@/features/program/application/edit-library";

import { type FormState, MOVE_MESSAGES, DELETE_MESSAGES, toFormState } from "./form-state";
import { isUuid, LIBRARY_PATH, staffContentRepository } from "./staff-content";

// Server Actions for the library categories (docs/technical-spec.md §7). Same rules as the other
// CMS actions: each one checks the staff role first and accepts only uuid ids.

const GONE: FormState = { status: "error", message: "Ya no existe: alguien más lo borró. Recarga la página." };
const IN_USE = "No puedes borrar una categoría que todavía tiene videos o ejercicios: quítalos primero.";
// The library has a handful of categories; a longer list is not one the screen showed.
const MAX_CATEGORIES = 100;

// Creates the category when `categoryId` is null, otherwise renames it.
export async function saveLibraryCategoryAction(categoryId: string | null, _previous: FormState, formData: FormData): Promise<FormState> {
  const repository = await staffContentRepository();
  if (categoryId !== null && !isUuid(categoryId)) return GONE;
  const name = formData.get("name");
  const values = { name: typeof name === "string" ? name : "" };
  const result = await saveLibraryCategory(repository, values, categoryId ?? undefined);
  if (result.status === "saved") {
    revalidatePath(LIBRARY_PATH, "layout");
    // A new category starts with an empty form; a rename keeps the name it has.
    if (categoryId === null) return { status: "saved", message: "Categoría creada." };
  }
  return toFormState(result, values, "category");
}

export async function deleteLibraryCategoryAction(categoryId: string): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(categoryId)) return GONE;
  const result = await deleteLibraryCategory(repository, categoryId);
  if (result.status === "in_use") return { status: "error", message: IN_USE };
  if (result.status !== "deleted") return { status: "error", message: DELETE_MESSAGES[result.status] };
  revalidatePath(LIBRARY_PATH, "layout");
  return { status: "saved", message: "Categoría borrada." };
}

export async function moveLibraryCategoryAction(categoryId: string, toIndex: number, seenOrder: string[]): Promise<FormState> {
  const repository = await staffContentRepository();
  const validOrder = Array.isArray(seenOrder) && seenOrder.length <= MAX_CATEGORIES && seenOrder.every(isUuid);
  if (!isUuid(categoryId) || !Number.isInteger(toIndex) || !validOrder) return GONE;
  const result = await moveLibraryCategory(repository, categoryId, toIndex, seenOrder);
  if (result.status !== "moved") {
    const message = result.status === "unavailable" ? "No pudimos mover la categoría. Intenta de nuevo en un momento." : MOVE_MESSAGES[result.status];
    return { status: "error", message };
  }
  revalidatePath(LIBRARY_PATH, "layout");
  return { status: "saved", message: "Orden guardado." };
}
