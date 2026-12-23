"use server";

import { revalidatePath } from "next/cache";

import { BROADCAST_PATH } from "./form-state";
import type { BroadcastFormState, PreviewResult } from "./form-state";
import {
  AUDIENCE_PARAM_MESSAGES,
  audienceLabel,
  audienceParamMessage,
  broadcastFieldMessage,
  formatBroadcastDate,
  isUuid,
  parseAudience,
  validateBroadcast,
  validateSchedule,
  type BroadcastField,
  type BroadcastProblem,
} from "../domain/broadcast";
import { staffBroadcastRepository } from "../infrastructure/server-broadcast";

// The Server Actions of the message composer (push-notifications T9b: S3). Each one runs with the
// signed-in staff member's session client; the database refuses anyone who is not staff and the
// cron is the only sender — these actions never deliver, they only write (or cancel) the row.

const AUDIENCE_FIELDS = ["kind", "programId", "days", "studentEmail"] as const;

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

// The audience the composer picked, still in its raw shape for the domain to validate. The student
// kind travels resolved (the action looked her up by email first).
function rawAudience(input: { kind: string; programId: string; days: string; userId: string }): Record<string, unknown> {
  switch (input.kind) {
    case "program":
      return { kind: "program", program_id: input.programId };
    case "inactive":
      return { kind: "inactive", days: input.days };
    case "student":
      return { kind: "student", user_id: input.userId };
    default:
      return { kind: input.kind };
  }
}

// The values the form shows again after a failed action (React resets forms after an action).
function valuesOf(formData: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const field of [...AUDIENCE_FIELDS, "title", "body", "url", "scheduleMode", "scheduledAt"] as const) {
    values[field] = text(formData, field);
  }
  return values;
}

const STORAGE_ERROR = "No pudimos programar el mensaje. Intenta de nuevo en un momento.";

export async function sendBroadcastAction(_previous: BroadcastFormState, formData: FormData): Promise<BroadcastFormState> {
  const repository = await staffBroadcastRepository();
  const values = valuesOf(formData);
  const kind = text(formData, "kind");
  const scheduleMode = text(formData, "scheduleMode") === "later" ? "later" : "now";
  try {
    // A student audience is picked by email: resolve her to the user id before validating.
    let userId = "";
    if (kind === "student") {
      const email = text(formData, "studentEmail").trim();
      if (email === "") return errorState(AUDIENCE_PARAM_MESSAGES.studentEmailRequired, { studentEmail: AUDIENCE_PARAM_MESSAGES.studentEmailRequired }, values);
      const student = await repository.studentByEmail(email);
      if (!student) return errorState(AUDIENCE_PARAM_MESSAGES.studentNotFound, { studentEmail: AUDIENCE_PARAM_MESSAGES.studentNotFound }, values);
      userId = student.userId;
    }
    const parsed = validateBroadcast({
      title: text(formData, "title"),
      body: text(formData, "body"),
      url: text(formData, "url"),
      audience: rawAudience({ kind, programId: text(formData, "programId"), days: text(formData, "days"), userId }),
    });
    if (!parsed.ok) return fieldErrorsState(parsed.errors, kind, values);
    const schedule = validateSchedule(scheduleMode, text(formData, "scheduledAt"), new Date());
    if (!schedule.ok) {
      return errorState(
        broadcastFieldMessage("scheduledAt", schedule.problem),
        { scheduledAt: broadcastFieldMessage("scheduledAt", schedule.problem) },
        values,
      );
    }
    await repository.insert({ ...parsed.value, scheduledAt: schedule.scheduledAt });
    revalidatePath(BROADCAST_PATH);
    return {
      status: "saved",
      message:
        scheduleMode === "later"
          ? `Mensaje programado para el ${formatBroadcastDate(schedule.scheduledAt)}.`
          : "Mensaje programado. Se enviará en los próximos minutos.",
    };
  } catch {
    return { status: "error", message: STORAGE_ERROR, values };
  }
}

export async function previewAudienceAction(input: { kind: string; programId?: string; days?: string; studentEmail?: string }): Promise<PreviewResult> {
  const repository = await staffBroadcastRepository();
  try {
    if (input.kind === "student") {
      const email = (input.studentEmail ?? "").trim();
      if (email === "") return { error: AUDIENCE_PARAM_MESSAGES.studentEmailRequired };
      const student = await repository.studentByEmail(email);
      if (!student) return { error: AUDIENCE_PARAM_MESSAGES.studentNotFound };
      const audience = { kind: "student" as const, user_id: student.userId };
      const count = await repository.countAudience(audience);
      return {
        count,
        label: audienceLabel(audience, { studentNames: new Map([[student.userId, student.displayName ?? student.email]]) }),
      };
    }
    const parsed = parseAudience(rawAudience({ kind: input.kind, programId: input.programId ?? "", days: input.days ?? "", userId: "" }));
    if (!parsed.ok) return { error: audienceParamMessage(input.kind, parsed.problem) };
    const count = await repository.countAudience(parsed.value);
    return { count, label: audienceLabel(parsed.value) };
  } catch {
    return { error: "No pudimos contar la audiencia. Intenta de nuevo en un momento." };
  }
}

const CANCEL_ERROR = "No pudimos cancelar. Intenta de nuevo en un momento.";

export async function cancelBroadcastAction(id: string): Promise<{ status: "saved" | "error"; message: string }> {
  const repository = await staffBroadcastRepository();
  if (!isUuid(id)) return { status: "error", message: "No encontramos ese mensaje." };
  try {
    const cancelled = await repository.cancel(id);
    revalidatePath(BROADCAST_PATH);
    return cancelled
      ? { status: "saved", message: "Mensaje cancelado." }
      : { status: "error", message: "Ya no está programado: recarga la página." };
  } catch {
    return { status: "error", message: CANCEL_ERROR };
  }
}

function errorState(message: string, fieldErrors: Record<string, string>, values: Record<string, string>): BroadcastFormState {
  return { status: "error", message, fieldErrors, values };
}

function fieldErrorsState(
  errors: Partial<Record<BroadcastField, BroadcastProblem>>,
  kind: string,
  values: Record<string, string>,
): BroadcastFormState {
  const fieldErrors: Record<string, string> = {};
  for (const [field, problem] of Object.entries(errors) as [BroadcastField, BroadcastProblem][]) {
    fieldErrors[field] = field === "audience" ? audienceParamMessage(kind, problem) : broadcastFieldMessage(field, problem);
  }
  return { status: "error", message: "Revisa los campos marcados.", fieldErrors, values };
}

// Exported for the tests only: the type of the repository dependency is the public seam.
