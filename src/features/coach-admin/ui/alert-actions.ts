"use server";

import { revalidatePath } from "next/cache";

import { acknowledgeAlert, resolveAlert } from "@/features/alerts/application/review-alert";
import { parseAlertSettings } from "@/features/alerts/domain/settings";

import { alertSettingsMessages, reviewResultMessage } from "./alert-validation";
import { staffAlertRepository } from "./alert-data";
import type { FormState } from "./form-state";
import { isUuid } from "./staff-content";

// Server Actions of the alerts inbox and its thresholds (odd/tasks/e7-check-ins.md S2, S4, S5). Each one
// checks the staff role first (`staffAlertRepository`), the use case checks it again, and the database
// functions refuse anyone who is not staff.

const SETTINGS_PATH = "/admin/alertas";

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

// The sidebar badge lives in the layout, so refresh the whole panel.
function refreshPanel() {
  revalidatePath("/admin", "layout");
}

const STORAGE_ERROR: FormState = { status: "error", message: "No pudimos guardar. Intenta de nuevo en un momento." };

export async function acknowledgeAlertAction(alertId: string): Promise<FormState> {
  const { role, repository } = await staffAlertRepository();
  try {
    const result = isUuid(alertId) ? await acknowledgeAlert(repository, { role }, alertId) : ({ status: "not_found" } as const);
    refreshPanel();
    return reviewResultMessage("acknowledge", result);
  } catch {
    return STORAGE_ERROR;
  }
}

export async function resolveAlertAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const { role, repository } = await staffAlertRepository();
  const alertId = text(formData, "alertId");
  const note = text(formData, "note");
  try {
    const result = isUuid(alertId) ? await resolveAlert(repository, { role }, alertId, note) : ({ status: "not_found" } as const);
    refreshPanel();
    const state = reviewResultMessage("resolve", result);
    return state.status === "error" ? { ...state, values: { note } } : state;
  } catch {
    return { ...STORAGE_ERROR, values: { note } };
  }
}

export async function saveAlertSettingsAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const { repository } = await staffAlertRepository();
  const values = {
    fatigueThreshold: text(formData, "fatigueThreshold"),
    fatigueWeeks: text(formData, "fatigueWeeks"),
    inactiveDays: text(formData, "inactiveDays"),
  };
  const parsed = parseAlertSettings(values);
  if (!parsed.ok) return { status: "error", message: "Revisa los campos marcados.", fieldErrors: alertSettingsMessages(parsed.errors), values };
  try {
    await repository.saveSettings(parsed.value);
  } catch {
    return { status: "error", message: "No pudimos guardar. Intenta de nuevo en un momento.", values };
  }
  revalidatePath(SETTINGS_PATH);
  return { status: "saved", message: "Umbrales guardados. Rigen desde la próxima corrida diaria." };
}
