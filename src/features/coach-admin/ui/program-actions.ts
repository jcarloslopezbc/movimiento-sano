"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  deleteBlock,
  deleteProgram,
  deleteWeek,
  moveBlock,
  saveBlock,
  saveProgram,
  saveWeek,
} from "@/features/program/application/edit-program";

import { DELETE_MESSAGES, type FormState, MOVE_MESSAGES, toFormState } from "./form-state";
import { isUuid, PROGRAMS_PATH, staffContentRepository } from "./staff-content";

// Server Actions of the content CMS (docs/technical-spec.md §7). Each one checks the staff role
// itself (staffContentRepository); bound ids come from the browser and are checked as uuids.

const PROGRAM_FIELDS = ["slug", "title", "durationWeeks", "isPublished", "monthsPerPeriod", "weeksPerBlock", "description", "accessFrom", "accessMode"] as const;
const BLOCK_FIELDS = [
  "position",
  "title",
  "quote",
  "goalMd",
  "guidelinesMd",
  "rpeMin",
  "rpeMax",
  "rirTarget",
  "fatigueGate",
  "progressionRule",
] as const;
const WEEK_FIELDS = ["position", "focusMd", "isPublished"] as const;

function read<F extends string>(formData: FormData, fields: readonly F[]): Record<F, string> {
  const values = {} as Record<F, string>;
  for (const field of fields) {
    const value = formData.get(field);
    values[field] = typeof value === "string" ? value : "";
  }
  return values;
}

const GONE: FormState = { status: "error", message: "Ya no existe: alguien más lo borró. Recarga la página." };

function refresh() {
  revalidatePath(PROGRAMS_PATH, "layout");
}

export async function saveProgramAction(
  programId: string | null,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const repository = await staffContentRepository();
  if (programId !== null && !isUuid(programId)) return GONE;
  const values = read(formData, PROGRAM_FIELDS);
  const result = await saveProgram(repository, values, programId ?? undefined);
  if (result.status === "saved") {
    refresh();
    if (programId === null) redirect(`${PROGRAMS_PATH}/${result.id}`);
  }
  return toFormState(result, values, "program");
}

export async function saveBlockAction(
  programId: string,
  blockId: string | null,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(programId) || (blockId !== null && !isUuid(blockId))) return GONE;
  const values = read(formData, BLOCK_FIELDS);
  const result = await saveBlock(repository, programId, values, blockId ?? undefined);
  if (result.status === "saved") {
    refresh();
    if (blockId === null) redirect(`${PROGRAMS_PATH}/${programId}/bloques/${result.id}`);
  }
  return toFormState(result, values, "block");
}

export async function saveWeekAction(
  blockId: string,
  weekId: string | null,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(blockId) || (weekId !== null && !isUuid(weekId))) return GONE;
  const values = read(formData, WEEK_FIELDS);
  const result = await saveWeek(repository, blockId, values, weekId ?? undefined);
  if (result.status === "saved") refresh();
  return toFormState(result, values, "week");
}

// Deleting a program or block leaves its page, so success redirects to the parent.
export async function deleteProgramAction(programId: string): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(programId)) return GONE;
  const result = await deleteProgram(repository, programId);
  if (result.status !== "deleted") return { status: "error", message: DELETE_MESSAGES[result.status] };
  refresh();
  redirect(PROGRAMS_PATH);
}

export async function deleteBlockAction(programId: string, blockId: string): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(programId) || !isUuid(blockId)) return GONE;
  const result = await deleteBlock(repository, blockId);
  if (result.status !== "deleted") return { status: "error", message: DELETE_MESSAGES[result.status] };
  refresh();
  redirect(`${PROGRAMS_PATH}/${programId}`);
}

export async function deleteWeekAction(weekId: string): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(weekId)) return GONE;
  const result = await deleteWeek(repository, weekId);
  if (result.status !== "deleted") return { status: "error", message: DELETE_MESSAGES[result.status] };
  refresh();
  return { status: "saved", message: "Semana borrada." };
}

export async function moveBlockAction(
  programId: string,
  blockId: string,
  toIndex: number,
  seenOrder: string[],
): Promise<FormState> {
  const repository = await staffContentRepository();
  const validOrder = Array.isArray(seenOrder) && seenOrder.every(isUuid);
  if (!isUuid(programId) || !isUuid(blockId) || !Number.isInteger(toIndex) || !validOrder) return GONE;
  const result = await moveBlock(repository, programId, blockId, toIndex, seenOrder);
  if (result.status !== "moved") return { status: "error", message: MOVE_MESSAGES[result.status] };
  refresh();
  return { status: "saved", message: "Orden guardado." };
}
