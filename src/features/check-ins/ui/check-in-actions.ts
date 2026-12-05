"use server";

import { redirect } from "next/navigation";

import { LOGIN_PATH } from "@/features/auth/domain/route-guard";
import { accessToday } from "@/features/workout-session/domain/today";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { saveCheckIn } from "../application/check-in";
import type { CheckInErrors } from "../domain/check-in";
import { createSupabaseCheckInRepository } from "../infrastructure/supabase-check-in-repository";

// What she sent, so the form shows her answers again after an error (React resets the form after an action).
export type SubmittedCheckIn = { fatigue: string; progressed: string; pain: string; painZones: string[]; notes: string };
export type CheckInFormState = { errors: CheckInErrors; message: string | null; values?: SubmittedCheckIn };

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value : "";
}

// Saves the check-in under her own session (student client, RLS decides) and shows the thanks page.
export async function saveCheckInAction(_previous: CheckInFormState, form: FormData): Promise<CheckInFormState> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect(LOGIN_PATH);
  const outcome = await saveCheckIn(createSupabaseCheckInRepository(supabase), {
    userId: data.user.id,
    today: accessToday(),
    raw: {
      fatigue: form.get("fatigue"),
      progressed: form.get("progressed"),
      pain: form.get("pain"),
      painZones: form.getAll("painZones"),
      notes: form.get("notes"),
    },
  });
  const values: SubmittedCheckIn = {
    fatigue: text(form.get("fatigue")),
    progressed: text(form.get("progressed")),
    pain: text(form.get("pain")),
    painZones: form.getAll("painZones").map(text),
    notes: text(form.get("notes")),
  };
  switch (outcome.status) {
    case "saved":
      redirect("/app/check-in?listo=1");
    case "invalid":
      return { errors: outcome.errors, message: "Revisa los campos marcados.", values };
    case "unavailable":
      return { errors: {}, message: "Tu check-in estará disponible cuando empiece tu semana." };
    case "error":
      return { errors: {}, message: "No pudimos guardar tu check-in. Inténtalo de nuevo en un momento.", values };
  }
}
