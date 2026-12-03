"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createLibraryItem, deleteLibraryItem, moveLibraryItem, updateLibraryItem } from "@/features/program/application/edit-library";
import { LIBRARY_CATEGORIES, type LibraryCategory } from "@/features/program/domain/library";

import { DELETE_MESSAGES, type FormState, MOVE_MESSAGES, toFormState, VIDEO_PROBLEM_MESSAGES } from "./form-state";
import { isUuid, LIBRARY_PATH, staffContentRepository, staffVideoLibrary } from "./staff-content";

// Server Actions for the video library (docs/technical-spec.md §7). Same rules as program-actions:
// each one checks the staff role first and accepts only uuid ids.

const FIELDS = ["category", "level", "bodyZones", "conditions", "whenToUseMd"] as const;
const GONE: FormState = { status: "error", message: "Ya no existe: alguien más lo borró. Recarga la página." };

function valuesOf(formData: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const field of FIELDS) {
    const value = formData.get(field);
    values[field] = typeof value === "string" ? value : "";
  }
  return values;
}

// `videoGuid`: the video chosen in the picker; it is read again from Bunny before saving.
export async function createLibraryItemAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const repository = await staffContentRepository();
  const values = valuesOf(formData);
  const guid = formData.get("videoGuid");
  const result = await createLibraryItem(repository, await staffVideoLibrary(), values, typeof guid === "string" ? guid : "");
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
  const values = valuesOf(formData);
  const result = await updateLibraryItem(repository, values, itemId);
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

export async function moveLibraryItemAction(
  category: LibraryCategory,
  itemId: string,
  toIndex: number,
  seenOrder: string[],
): Promise<FormState> {
  const repository = await staffContentRepository();
  const validOrder = Array.isArray(seenOrder) && seenOrder.length <= MAX_CATEGORY_ITEMS && seenOrder.every(isUuid);
  if (!LIBRARY_CATEGORIES.includes(category) || !isUuid(itemId) || !Number.isInteger(toIndex) || !validOrder) return GONE;
  const result = await moveLibraryItem(repository, category, itemId, toIndex, seenOrder);
  if (result.status !== "moved") {
    const message = result.status === "unavailable" ? "No pudimos mover el video. Intenta de nuevo en un momento." : MOVE_MESSAGES[result.status];
    return { status: "error", message };
  }
  revalidatePath(LIBRARY_PATH, "layout");
  return { status: "saved", message: "Orden guardado." };
}
