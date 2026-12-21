"use server";

import { redirect } from "next/navigation";

import { LOGIN_PATH } from "@/features/auth/domain/route-guard";
import type { SubmittedCheckIn } from "@/features/check-ins/ui/check-in-actions";
import type { CheckInErrors } from "@/features/check-ins/domain/check-in";
import { createSupabaseCheckInRepository } from "@/features/check-ins/infrastructure/supabase-check-in-repository";
import { accessToday } from "@/features/workout-session/domain/today";
import { createSupabaseWorkoutRepository } from "@/features/workout-session/infrastructure/supabase-workout-repository";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { advanceToNextWeek } from "../application/next-week";

// What she sent comes back after an error, so the form never loses her reason or answers.
export type NextWeekFormState = { errors: CheckInErrors; message: string | null; reason?: string; values?: SubmittedCheckIn };

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value : "";
}

function whole(value: FormDataEntryValue | null): number {
  const parsed = Number(text(value));
  return Number.isInteger(parsed) ? parsed : 0;
}

// odd/tasks/e21-week-by-completion.md S3-S6: "Pasar sin check-in" skips the check-in; otherwise the
// check-in shown on the form is saved first. Back on Today once she moved (or another tab moved her).
export async function advanceAction(_previous: NextWeekFormState, form: FormData): Promise<NextWeekFormState> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect(LOGIN_PATH);
  const values: SubmittedCheckIn = {
    fatigue: text(form.get("fatigue")),
    progressed: text(form.get("progressed")),
    pain: text(form.get("pain")),
    painZones: form.getAll("painZones").map(text),
    notes: text(form.get("notes")),
  };
  const reason = text(form.get("reason"));
  const withCheckIn = text(form.get("checkIn")) === "1" && text(form.get("intent")) !== "skip";
  const outcome = await advanceToNextWeek(
    { weeks: createSupabaseWorkoutRepository(supabase), checkIns: createSupabaseCheckInRepository(supabase) },
    {
      userId: data.user.id,
      today: accessToday(),
      from: { blockPosition: whole(form.get("fromBlock")), weekInBlock: whole(form.get("fromWeek")) },
      reason,
      checkIn: withCheckIn ? { ...values } : null,
    },
  );
  switch (outcome.status) {
    case "advanced":
    case "finished":
    case "moved_on":
      redirect("/app");
    case "stayed":
      redirect("/app/siguiente-semana");
    case "invalid":
      return { errors: outcome.errors, message: "Revisa los campos del check-in o pasa sin check-in.", reason, values };
    case "unavailable":
      return { errors: {}, message: "No encontramos tu programa activo.", reason, values };
    case "error":
      return { errors: {}, message: "No pudimos pasarte a la siguiente semana. Inténtalo de nuevo en un momento.", reason, values };
  }
}
