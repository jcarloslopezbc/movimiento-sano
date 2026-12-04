"use server";

import { revalidatePath } from "next/cache";

import { requireStaff } from "@/features/profiles/ui/require-staff";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { parseEnrollmentEdit, parseManualGrant } from "./enrollment-validation";
import type { FormState } from "./form-state";
import { isUuid } from "./staff-content";

// Server Actions of /admin/inscripciones (odd/tasks/e3-payments.md S5): manual grants and the
// status, end date and drip override of an enrollment. Each one checks the staff role first; the
// "enrollments: staff manage" RLS policy checks again.

const ENROLLMENTS_PATH = "/admin/inscripciones";

const GENERIC: FormState = { status: "error", message: "No pudimos guardar. Intenta de nuevo en un momento." };

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

// "Today" for access is always Mexico City time (public.access_today()).
function today(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date());
}

export async function grantEnrollmentAction(_previous: FormState, formData: FormData): Promise<FormState> {
  await requireStaff();
  const values = {
    email: text(formData, "email"),
    programId: text(formData, "programId"),
    scope: text(formData, "scope"),
    blockFrom: text(formData, "blockFrom"),
    blockTo: text(formData, "blockTo"),
    startsOn: text(formData, "startsOn"),
    endsOn: text(formData, "endsOn"),
    unlockOffset: text(formData, "unlockOffset"),
  };
  const parsed = parseManualGrant(values, today());
  if (!parsed.ok) return { status: "error", message: "Revisa los campos marcados.", fieldErrors: parsed.errors, values };

  const supabase = await createServerSupabase();
  const found = await supabase.rpc("find_user_by_email", { lookup: parsed.value.email });
  if (found.error) return { ...GENERIC, values };
  const user = (found.data as { user_id: string }[] | null)?.[0];
  if (!user) {
    const message = "No hay una cuenta con ese correo. La alumna debe entrar a la app una vez primero.";
    return { status: "error", message, fieldErrors: { email: message }, values };
  }

  const { error } = await supabase.from("enrollments").insert({
    user_id: user.user_id,
    program_id: parsed.value.programId,
    status: "active",
    source: "manual",
    starts_on: parsed.value.startsOn,
    ends_on: parsed.value.endsOn,
    block_from: parsed.value.blockFrom,
    block_to: parsed.value.blockTo,
    unlock_offset: parsed.value.unlockOffset,
  });
  if (error) {
    if (error.code === "23503") {
      const message = "Ese programa ya no existe. Recarga la página.";
      return { status: "error", message, fieldErrors: { programId: message }, values };
    }
    return { ...GENERIC, values };
  }
  revalidatePath(ENROLLMENTS_PATH);
  return { status: "saved", message: "Inscripción creada." };
}

export async function updateEnrollmentAction(enrollmentId: string, startsOn: string, _previous: FormState, formData: FormData): Promise<FormState> {
  await requireStaff();
  const values = { status: text(formData, "status"), endsOn: text(formData, "endsOn"), unlockOffset: text(formData, "unlockOffset") };
  if (!isUuid(enrollmentId)) return { status: "error", message: "Ya no existe esa inscripción. Recarga la página.", values };
  const parsed = parseEnrollmentEdit(values, startsOn);
  if (!parsed.ok) return { status: "error", message: "Revisa los campos marcados.", fieldErrors: parsed.errors, values };

  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("enrollments")
    .update({ status: parsed.value.status, ends_on: parsed.value.endsOn, unlock_offset: parsed.value.unlockOffset })
    .eq("id", enrollmentId)
    .select("id");
  if (error) return { ...GENERIC, values };
  if (!data || data.length === 0) return { status: "error", message: "Ya no existe esa inscripción. Recarga la página.", values };
  revalidatePath(ENROLLMENTS_PATH);
  return { status: "saved", message: "Guardado." };
}
