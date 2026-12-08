"use server";

import { accessToday } from "@/features/workout-session/domain/today";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { toggleHabit } from "../application/habits";
import { createSupabaseHabitRepository } from "../infrastructure/supabase-habit-repository";

// Checks or unchecks one habit on one day for the signed-in student (odd/tasks/e14-wix-parity.md S4).
// RLS is the last word: only her own checks, only this week up to today.

export type ToggleHabitOutcome = { status: "saved" } | { status: "error"; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function toggleHabitAction(input: { habitId: string; day: string; checked: boolean }): Promise<ToggleHabitOutcome> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { status: "error", message: "Tu sesión terminó. Vuelve a entrar." };
  if (!UUID.test(String(input?.habitId)) || typeof input?.checked !== "boolean") return { status: "error", message: "No pudimos guardar el hábito." };
  const result = await toggleHabit(createSupabaseHabitRepository(supabase), {
    userId: data.user.id,
    today: accessToday(),
    habitId: input.habitId,
    day: String(input.day),
    checked: input.checked,
  });
  switch (result.status) {
    case "saved":
      return { status: "saved" };
    case "closed":
      return { status: "error", message: "Solo puedes marcar los días de esta semana hasta hoy." };
    case "unavailable":
      return { status: "error", message: "No pudimos guardar. Inténtalo de nuevo en un momento." };
  }
}
