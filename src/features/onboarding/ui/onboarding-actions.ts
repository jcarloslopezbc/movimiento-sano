"use server";

import { redirect } from "next/navigation";

import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { submitOnboarding } from "../application/submit-onboarding";
import { createSupabaseOnboardingRepository } from "../infrastructure/supabase-onboarding-repository";
import { readOnboardingInput, type OnboardingState } from "./onboarding-state";

// "Empezar": saves her answers and acceptances, then opens the student app.
export async function submitOnboardingAction(_previous: OnboardingState, formData: FormData): Promise<OnboardingState> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  const input = readOnboardingInput(formData);
  const result = await submitOnboarding(
    { repository: createSupabaseOnboardingRepository(supabase) },
    { userId: data.user?.id ?? null, input },
  );
  switch (result.status) {
    case "saved":
      redirect("/app");
    case "invalid":
      return { message: "Revisa las respuestas marcadas.", errors: result.errors, values: input };
    case "unauthenticated":
      return { message: "Tu sesión terminó. Vuelve a entrar para continuar.", values: input };
    case "unavailable":
      return { message: "No pudimos guardar tus respuestas. Inténtalo de nuevo en un momento.", values: input };
  }
}
