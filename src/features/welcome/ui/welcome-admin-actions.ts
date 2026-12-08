"use server";

import { revalidatePath } from "next/cache";

import type { FormState } from "@/features/coach-admin/ui/form-state";
import { isUuid, PROGRAMS_PATH } from "@/features/coach-admin/ui/staff-content";
import { requireStaff } from "@/features/profiles/ui/require-staff";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { addEquipment, deleteEquipment, type EditResult, saveWelcomeText, updateEquipment } from "../application/welcome";
import { createSupabaseWelcomeRepository } from "../infrastructure/supabase-welcome-repository";

// Server Actions of a program's welcome section (odd/tasks/e14-wix-parity.md S2). Staff check
// first and uuid ids only; RLS checks again.

const GONE: FormState = { status: "error", message: "Ya no existe: alguien más lo borró. Recarga la página." };
const UNAVAILABLE = "No pudimos guardar. Intenta de nuevo en un momento.";

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

async function repository() {
  await requireStaff();
  return createSupabaseWelcomeRepository(await createServerSupabase());
}

function toState(result: EditResult, values: Record<string, string>, saved: string): FormState {
  if (result.status === "unavailable") return { status: "error", message: UNAVAILABLE, values };
  if (result.status === "invalid") {
    const fieldErrors: Record<string, string> = {};
    if ("welcomeMd" in result.errors) fieldErrors.welcomeMd = "Máximo 4000 caracteres.";
    if ("name" in result.errors) fieldErrors.name = "Escribe qué necesita (máximo 80 caracteres).";
    if ("url" in result.errors) fieldErrors.url = "Usa un enlace que empiece con https:// (o déjalo vacío).";
    return { status: "error", message: "Revisa los campos marcados.", fieldErrors, values };
  }
  revalidatePath(PROGRAMS_PATH, "layout");
  revalidatePath("/app", "layout");
  return { status: "saved", message: saved };
}

export async function saveWelcomeTextAction(programId: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const repo = await repository();
  if (!isUuid(programId)) return GONE;
  const values = { welcomeMd: text(formData, "welcomeMd") };
  return toState(await saveWelcomeText(repo, { programId, text: values.welcomeMd }), values, "Listo. Guardamos la bienvenida.");
}

export async function addEquipmentAction(programId: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const repo = await repository();
  if (!isUuid(programId)) return GONE;
  const values = { name: text(formData, "name"), url: text(formData, "url") };
  return toState(await addEquipment(repo, { programId, ...values }), values, "Listo. Agregamos el artículo.");
}

export async function updateEquipmentAction(id: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const repo = await repository();
  if (!isUuid(id)) return GONE;
  const values = { name: text(formData, "name"), url: text(formData, "url") };
  return toState(await updateEquipment(repo, { id, ...values }), values, "Listo. Guardamos el artículo.");
}

export async function deleteEquipmentAction(id: string): Promise<FormState> {
  const repo = await repository();
  if (!isUuid(id)) return GONE;
  return toState(await deleteEquipment(repo, { id }), {}, "Artículo quitado.");
}
