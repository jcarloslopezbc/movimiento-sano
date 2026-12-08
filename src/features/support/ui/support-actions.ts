"use server";

import { revalidatePath } from "next/cache";

import type { FormState } from "@/features/coach-admin/ui/form-state";
import { requireStaff } from "@/features/profiles/ui/require-staff";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { saveSupportContact } from "../application/save-support-contact";
import { createSupportContactWriter } from "../infrastructure/supabase-support-contact-writer";

const SUPPORT_PATH = "/admin/soporte";

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

// Server Action of /admin/soporte (odd/tasks/e13-account-screen.md S8). Checks the staff role first;
// RLS checks again.
export async function saveSupportContactAction(_previous: FormState, formData: FormData): Promise<FormState> {
  await requireStaff();
  const values = { whatsappNumber: text(formData, "whatsappNumber"), email: text(formData, "email") };
  const result = await saveSupportContact(createSupportContactWriter(await createServerSupabase()), values);
  if (result.status === "invalid") {
    const fieldErrors: Record<string, string> = {};
    if (result.errors.whatsappNumber) fieldErrors.whatsappNumber = "Escribe el número con lada del país, solo dígitos, espacios o guiones (8 a 15 dígitos).";
    if (result.errors.email) fieldErrors.email = "Escribe un correo válido, por ejemplo soporte@correo.com.";
    return { status: "error", message: "Revisa los campos marcados.", fieldErrors, values };
  }
  if (result.status === "unavailable") {
    return { status: "error", message: "No pudimos guardar. Intenta de nuevo en un momento.", values };
  }
  revalidatePath(SUPPORT_PATH);
  return { status: "saved", message: "Listo. Guardamos el contacto de soporte." };
}
