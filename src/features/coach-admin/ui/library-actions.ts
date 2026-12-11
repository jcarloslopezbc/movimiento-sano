"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  createLibraryItem,
  deleteLibraryItem,
  moveLibraryExercise,
  moveLibraryItem,
  updateLibraryItem,
} from "@/features/program/application/edit-library";

import { DELETE_MESSAGES, type FormState, MOVE_MESSAGES, toFormState, VIDEO_PROBLEM_MESSAGES } from "./form-state";
import { isUuid, LIBRARY_PATH, staffContentRepository, staffVideoLibrary } from "./staff-content";

// Server Actions for the video library (docs/technical-spec.md §7). Same rules as program-actions:
// each one checks the staff role first and accepts only uuid ids.

const FIELDS = ["level", "bodyZones", "conditions", "whenToUseMd"] as const;
const GONE: FormState = { status: "error", message: "Ya no existe: alguien más lo borró. Recarga la página." };

// `categoryIds`: one entry per checked category. The ids come back to the form joined by commas.
function valuesOf(formData: FormData): { values: Record<string, string>; categoryIds: string[] } {
  const values: Record<string, string> = {};
  for (const field of FIELDS) {
    const value = formData.get(field);
    values[field] = typeof value === "string" ? value : "";
  }
  const categoryIds = formData.getAll("categoryIds").filter((id): id is string => typeof id === "string");
  values.categoryIds = categoryIds.join(",");
  return { values, categoryIds };
}

// `videoGuid`: the video chosen in the picker; it is read again from Bunny before saving.
export async function createLibraryItemAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const repository = await staffContentRepository();
  const { values, categoryIds } = valuesOf(formData);
  const guid = formData.get("videoGuid");
  const result = await createLibraryItem(
    repository,
    await staffVideoLibrary(),
    { ...values, categoryIds },
    typeof guid === "string" ? guid : "",
  );
  if (result.status === "not_configured" || result.status === "video_not_found" || result.status === "not_ready") {
    const message = VIDEO_PROBLEM_MESSAGES[result.status];
    return { status: "error", message, fieldErrors: { video: message }, values };
  }
  if (result.status === "saved") {
    revalidatePath(LIBRARY_PATH, "layout");
    redirect(`${LIBRARY_PATH}/${result.id}`);
  }
  return toFormState(result, values, "library");
}

export async function updateLibraryItemAction(itemId: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(itemId)) return GONE;
  const { values, categoryIds } = valuesOf(formData);
  const result = await updateLibraryItem(repository, { ...values, categoryIds }, itemId);
  if (result.status === "saved") revalidatePath(LIBRARY_PATH, "layout");
  return toFormState(result, values, "library");
}

export async function deleteLibraryItemAction(itemId: string): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(itemId)) return GONE;
  const result = await deleteLibraryItem(repository, itemId);
  if (result.status !== "deleted") return { status: "error", message: DELETE_MESSAGES[result.status] };
  revalidatePath(LIBRARY_PATH, "layout");
  redirect(LIBRARY_PATH);
}

// The library has about 56 videos (spec §1.2); a category list longer than this is not one the
// screen showed.
const MAX_CATEGORY_ITEMS = 500;

function validMove(categoryId: string, id: string, toIndex: number, seenOrder: string[]): boolean {
  const validOrder = Array.isArray(seenOrder) && seenOrder.length <= MAX_CATEGORY_ITEMS && seenOrder.every(isUuid);
  return isUuid(categoryId) && isUuid(id) && Number.isInteger(toIndex) && validOrder;
}

async function moveResult(result: Awaited<ReturnType<typeof moveLibraryItem>>, what: string): Promise<FormState> {
  if (result.status !== "moved") {
    const message = result.status === "unavailable" ? `No pudimos mover ${what}. Intenta de nuevo en un momento.` : MOVE_MESSAGES[result.status];
    return { status: "error", message };
  }
  revalidatePath(LIBRARY_PATH, "layout");
  return { status: "saved", message: "Orden guardado." };
}

export async function moveLibraryItemAction(categoryId: string, itemId: string, toIndex: number, seenOrder: string[]): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!validMove(categoryId, itemId, toIndex, seenOrder)) return GONE;
  return moveResult(await moveLibraryItem(repository, categoryId, itemId, toIndex, seenOrder), "el video");
}

export async function moveLibraryExerciseAction(categoryId: string, exerciseId: string, toIndex: number, seenOrder: string[]): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!validMove(categoryId, exerciseId, toIndex, seenOrder)) return GONE;
  return moveResult(await moveLibraryExercise(repository, categoryId, exerciseId, toIndex, seenOrder), "el ejercicio");
}
