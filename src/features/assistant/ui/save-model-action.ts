"use server";

import { revalidatePath } from "next/cache";

import type { FormState } from "@/features/coach-admin/ui/form-state";
import { requireStaff } from "@/features/profiles/ui/require-staff";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { createSupabaseAssistantSettings } from "../infrastructure/supabase-assistant-settings";
import { parseAssistantModel } from "./model-validation";

// S3: the staff sets the OpenRouter model. Checks the staff role first; RLS checks again.
export async function saveAssistantModelAction(_previous: FormState, formData: FormData): Promise<FormState> {
  await requireStaff();
  const raw = formData.get("model");
  const values = { model: typeof raw === "string" ? raw : "" };
  const parsed = parseAssistantModel(values.model);
  if (!parsed.ok) return { status: "error", message: "Revisa el campo marcado.", fieldErrors: { model: parsed.message }, values };
  try {
    await createSupabaseAssistantSettings(await createServerSupabase()).setModel(parsed.value);
  } catch {
    return { status: "error", message: "No pudimos guardar. Intenta de nuevo en un momento.", values };
  }
  revalidatePath("/admin/asistente");
  return { status: "saved", message: "Modelo guardado. Rige desde el próximo mensaje." };
}
