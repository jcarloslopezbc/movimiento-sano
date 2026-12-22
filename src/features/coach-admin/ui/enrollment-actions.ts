"use server";

import { revalidatePath } from "next/cache";

import { requireStaff } from "@/features/profiles/ui/require-staff";
import { sendNotification, sendStaffNotification } from "@/features/notifications/infrastructure/server-notifications";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { parseEnrollmentEdit, parseManualGrant, parsePosition } from "./enrollment-validation";
import type { FormState } from "./form-state";
import { isUuid } from "./staff-content";

// Server Actions of /admin/inscripciones (odd/tasks/e3-payments.md S5): manual grants and the
// status and end date of an enrollment, and the student's place in its program (odd/tasks/e21-week-by-completion.md S7). Each one checks the staff role first; the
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

  const { data, error } = await supabase
    .from("enrollments")
    .insert({
      user_id: user.user_id,
      program_id: parsed.value.programId,
      status: "active",
      source: "manual",
      starts_on: parsed.value.startsOn,
      ends_on: parsed.value.endsOn,
      block_from: parsed.value.blockFrom,
      block_to: parsed.value.blockTo,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23503") {
      const message = "Ese programa ya no existe. Recarga la página.";
      return { status: "error", message, fieldErrors: { programId: message }, values };
    }
    return { ...GENERIC, values };
  }
  revalidatePath(ENROLLMENTS_PATH);
  await noticeManualGrant(supabase, { enrollmentId: (data as { id: string }).id, userId: user.user_id, email: parsed.value.email, programId: parsed.value.programId });
  return { status: "saved", message: "Inscripción creada." };
}

// The notices of a manual grant (push-notifications T4), sent after the enrollment already exists,
// and never able to fail the action: every failure here is logged and swallowed. The staff notice
// is the enrollment itself; the student gets the confirmed-payment kind (the catalogue has no
// manual-grant kind) with the enrollment id as its dedup key.
async function noticeManualGrant(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  grant: { enrollmentId: string; userId: string; email: string; programId: string },
): Promise<void> {
  try {
    const { data: program, error } = await supabase.from("programs").select("title").eq("id", grant.programId).maybeSingle();
    if (error) throw new Error(`Could not read the program of the manual grant: ${error.message}`, { cause: error });
    const title = (program as { title: string } | null)?.title ?? "Programa";
    await sendStaffNotification({ kind: "staff.enrollment", data: { student: grant.email, program: title }, dedupKey: `enrollment:${grant.enrollmentId}` });
    await sendNotification({ kind: "student.enrollment_granted", data: { program: title }, recipients: [grant.userId], dedupKey: `enrollment-grant:${grant.enrollmentId}` });
  } catch (error) {
    console.error("Could not record the manual-grant notice", error);
  }
}

export async function updateEnrollmentAction(enrollmentId: string, startsOn: string, _previous: FormState, formData: FormData): Promise<FormState> {
  await requireStaff();
  const values = { status: text(formData, "status"), endsOn: text(formData, "endsOn") };
  if (!isUuid(enrollmentId)) return { status: "error", message: "Ya no existe esa inscripción. Recarga la página.", values };
  const parsed = parseEnrollmentEdit(values, startsOn);
  if (!parsed.ok) return { status: "error", message: "Revisa los campos marcados.", fieldErrors: parsed.errors, values };

  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("enrollments")
    .update({ status: parsed.value.status, ends_on: parsed.value.endsOn })
    .eq("id", enrollmentId)
    .select("id");
  if (error) return { ...GENERIC, values };
  if (!data || data.length === 0) return { status: "error", message: "Ya no existe esa inscripción. Recarga la página.", values };
  revalidatePath(ENROLLMENTS_PATH);
  return { status: "saved", message: "Guardado." };
}

// "Mover a bloque X · semana Y" (odd/tasks/e21-week-by-completion.md S7): `set_program_position` checks
// the staff role, that the enrollment is valid today and that it bought the block.
export async function moveStudentAction(enrollmentId: string, range: { first: number; last: number; weeksPerBlock: number }, _previous: FormState, formData: FormData): Promise<FormState> {
  await requireStaff();
  const values = { block: text(formData, "block"), week: text(formData, "week") };
  if (!isUuid(enrollmentId)) return { status: "error", message: "Ya no existe esa inscripción. Recarga la página.", values };
  const parsed = parsePosition(values, range, range.weeksPerBlock);
  if (!parsed.ok) return { status: "error", message: "Revisa los campos marcados.", fieldErrors: parsed.errors, values };

  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("set_program_position", {
    enrollment: enrollmentId,
    block: parsed.value.blockPosition,
    target_week: parsed.value.weekInBlock,
  });
  if (error) {
    if (error.code === "22023") return { status: "error", message: "Esa inscripción no está vigente hoy o no incluye ese bloque.", values };
    if (error.code === "P0002") return { status: "error", message: "Ya no existe esa inscripción. Recarga la página.", values };
    return { ...GENERIC, values };
  }
  revalidatePath(ENROLLMENTS_PATH);
  return { status: "saved", message: `Movida al bloque ${parsed.value.blockPosition}, semana ${parsed.value.weekInBlock}.` };
}
