"use server";

import { revalidatePath } from "next/cache";

import { accessToday } from "@/features/workout-session/domain/today";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { markWelcomeSeen } from "../application/welcome";
import { createSupabaseWelcomeRepository } from "../infrastructure/supabase-welcome-repository";

// She opened the welcome (odd/tasks/e23-welcome-unread.md S2, S3): recorded under her own session for
// the program she is enrolled in today. If it fails, Today keeps highlighting it; nothing else breaks.
export async function markWelcomeSeenAction(): Promise<void> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  try {
    await markWelcomeSeen(createSupabaseWelcomeRepository(supabase), { userId: data.user.id, today: accessToday() });
    revalidatePath("/app");
  } catch (error) {
    console.error("Could not record that she opened the welcome", error);
  }
}
