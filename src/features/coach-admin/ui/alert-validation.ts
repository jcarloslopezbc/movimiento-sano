import { type AlertSettingsField, type SettingsProblem, SETTINGS_RANGES } from "@/features/alerts/domain/settings";
import type { ReviewResult } from "@/features/alerts/application/review-alert";

import type { FormState } from "./form-state";

// Spanish messages for the alert Server Actions (odd/tasks/e7-check-ins.md S2, S4).

const NOTE_REQUIRED = "Escribe una nota para resolver la alerta.";

export function reviewResultMessage(action: "acknowledge" | "resolve", result: ReviewResult): FormState {
  switch (result.status) {
    case "ok":
      return { status: "saved", message: action === "acknowledge" ? "Alerta marcada como revisada." : "Alerta resuelta." };
    case "note_required":
      return { status: "error", message: NOTE_REQUIRED, fieldErrors: { note: NOTE_REQUIRED } };
    case "note_too_long":
      return { status: "error", message: "La nota admite hasta 2000 caracteres.", fieldErrors: { note: "La nota admite hasta 2000 caracteres." } };
    case "already_resolved":
      return { status: "error", message: "Esa alerta ya estaba resuelta." };
    case "not_found":
      return { status: "error", message: "No encontramos esa alerta. Recarga la página." };
    case "forbidden":
      return { status: "error", message: "Solo el equipo puede revisar alertas." };
  }
}

export function alertSettingsMessages(errors: Partial<Record<AlertSettingsField, SettingsProblem>>): Record<string, string> {
  const messages: Record<string, string> = {};
  for (const [field, problem] of Object.entries(errors) as [AlertSettingsField, SettingsProblem][]) {
    const [min, max] = SETTINGS_RANGES[field];
    messages[field] = problem === "invalid" ? "Usa un número entero." : `Elige de ${min} a ${max}.`;
  }
  return messages;
}
