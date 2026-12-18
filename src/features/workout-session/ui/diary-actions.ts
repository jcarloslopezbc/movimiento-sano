"use server";

import { revalidatePath } from "next/cache";

import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { saveDiary } from "../application/save-diary";
import type { SessionDiary } from "../domain/session-diary";
import { createSupabaseWorkoutRepository } from "../infrastructure/supabase-workout-repository";
import { SESSION_ENDED } from "./session-messages";

// Post-session diary (odd/tasks/e14-wix-parity.md S3), saved under her own session (RLS: her sessions only).

// `saved` carries what was stored, so the card shows it without waiting for the page to reload.
export type DiaryFormState = { status: "idle" | "error"; message: string | null } | { status: "saved"; message: string; diary: SessionDiary };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function saveDiaryAction(_previous: DiaryFormState, form: FormData): Promise<DiaryFormState> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { status: "error", message: SESSION_ENDED };
  const sessionId = form.get("sessionId");
  if (typeof sessionId !== "string" || !UUID.test(sessionId)) return { status: "error", message: "No encontramos esta sesión. Recarga la página." };
  const result = await saveDiary(createSupabaseWorkoutRepository(supabase), {
    sessionId,
    input: { feeling: form.get("feeling"), toImprove: form.get("toImprove"), rpe: form.get("rpe") },
  });
  switch (result.status) {
    case "saved":
      revalidatePath("/app");
      return { status: "saved", message: "Diario guardado.", diary: result.diary };
    case "invalid":
      return { status: "error", message: "Escribe al menos una respuesta (máximo 1000 caracteres) o elige tu RPE." };
    case "refused":
      return { status: "error", message: "No pudimos guardar tu diario. Recarga la página e inténtalo de nuevo." };
    case "unavailable":
      return { status: "error", message: "No pudimos guardar. Inténtalo de nuevo en un momento." };
  }
}
