"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  deleteBlockMapping,
  deleteDay,
  deleteTemplate,
  saveBlockMapping,
  saveDay,
  saveTemplate,
} from "@/features/program/application/edit-routine";

import { DELETE_MESSAGES, type FormState, toFormState } from "./form-state";
import { isUuid, PROGRAMS_PATH, staffContentRepository } from "./staff-content";

// Server Actions for routines, their days and block mappings (docs/technical-spec.md §7). Same
// rules as program-actions: each one checks the staff role first and accepts only uuid ids.

function read(formData: FormData, fields: readonly string[]): Record<string, string> {
  const values: Record<string, string> = {};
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

const routinePath = (programId: string, templateId: string) => `${PROGRAMS_PATH}/${programId}/rutinas/${templateId}`;

export async function saveTemplateAction(
  programId: string,
  templateId: string | null,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(programId) || (templateId !== null && !isUuid(templateId))) return GONE;
  const values = read(formData, ["environment", "level", "title", "coverWeeks", "progressionMd", "isPublished"]);
  const result = await saveTemplate(repository, programId, values, templateId ?? undefined);
  if (result.status === "saved") {
    refresh();
    if (templateId === null) redirect(routinePath(programId, result.id));
  }
  return toFormState(result, values, "template");
}

export async function deleteTemplateAction(programId: string, templateId: string): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(programId) || !isUuid(templateId)) return GONE;
  const result = await deleteTemplate(repository, templateId);
  if (result.status !== "deleted") return { status: "error", message: DELETE_MESSAGES[result.status] };
  refresh();
  redirect(`${PROGRAMS_PATH}/${programId}`);
}

export async function saveDayAction(
  templateId: string,
  dayId: string | null,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(templateId) || (dayId !== null && !isUuid(dayId))) return GONE;
  const values = read(formData, ["weekFrom", "weekTo", "dayIndex", "title"]);
  const result = await saveDay(repository, templateId, values, dayId ?? undefined);
  if (result.status === "saved") refresh();
  return toFormState(result, values, "day");
}

export async function deleteDayAction(dayId: string): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(dayId)) return GONE;
  const result = await deleteDay(repository, dayId);
  if (result.status !== "deleted") return { status: "error", message: DELETE_MESSAGES[result.status] };
  refresh();
  return { status: "saved", message: "Día borrado." };
}

// The form asks for the first routine week of the block ("firstWeek"); storage keeps the offset.
export async function saveBlockMappingAction(templateId: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(templateId)) return GONE;
  const values = read(formData, ["blockId", "firstWeek"]);
  // Whole numbers shift by one; anything else goes through as typed so validation names it.
  const firstWeek = values.firstWeek!.trim();
  const weekOffset = /^-?\d+$/.test(firstWeek) ? String(Number(firstWeek) - 1) : firstWeek;
  if (values.blockId && !isUuid(values.blockId)) return GONE;
  const result = await saveBlockMapping(repository, templateId, { blockId: values.blockId, weekOffset });
  if (result.status === "saved") refresh();
  const state = toFormState(result, values, "mapping");
  if (state.fieldErrors?.weekOffset) {
    const { weekOffset: message, ...others } = state.fieldErrors;
    state.fieldErrors = { ...others, firstWeek: message };
  }
  return state;
}

export async function deleteBlockMappingAction(mappingId: string): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(mappingId)) return GONE;
  const result = await deleteBlockMapping(repository, mappingId);
  if (result.status !== "deleted") return { status: "error", message: DELETE_MESSAGES[result.status] };
  refresh();
  return { status: "saved", message: "Bloque quitado de la rutina." };
}
