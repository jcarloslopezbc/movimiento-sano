"use server";

import { revalidatePath } from "next/cache";

import type { FormState } from "@/features/coach-admin/ui/form-state";
import { requireStaff } from "@/features/profiles/ui/require-staff";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { addHabit, type ManageHabitResult, updateHabit } from "../application/manage-habits";
import { createSupabaseHabitAdminRepository } from "../infrastructure/supabase-habit-repository";

// Server Actions of /admin/habitos (odd/tasks/e14-wix-parity.md S4). Staff check first; RLS checks again.

const HABITS_PATH = "/admin/habitos";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function toState(result: ManageHabitResult, values: Record<string, string>, saved: string): FormState {
  if (result.status === "invalid") return { status: "error", message: "Revisa el campo marcado.", fieldErrors: { title: result.message }, values };
  if (result.status === "unavailable") return { status: "error", message: result.message, values };
  revalidatePath(HABITS_PATH);
  revalidatePath("/app");
  return { status: "saved", message: saved };
}

export async function addHabitAction(_previous: FormState, formData: FormData): Promise<FormState> {
  await requireStaff();
  const values = { title: text(formData, "title") };
  const result = await addHabit(createSupabaseHabitAdminRepository(await createServerSupabase()), values);
  return toState(result, values, "Listo. Agregamos el hábito.");
}

export async function updateHabitAction(_previous: FormState, formData: FormData): Promise<FormState> {
  await requireStaff();
  const id = text(formData, "id");
  if (!UUID.test(id)) return { status: "error", message: "No encontramos este hábito. Recarga la página." };
  const values = { title: text(formData, "title"), isActive: formData.get("isActive") === "on" ? "on" : "" };
  const result = await updateHabit(createSupabaseHabitAdminRepository(await createServerSupabase()), { id, title: values.title, isActive: values.isActive === "on" });
  return toState(result, values, "Listo. Guardamos el hábito.");
}
