import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import { LOGIN_PATH } from "@/features/auth/domain/route-guard";
import { isStaff } from "@/features/profiles/domain/role";
import { readOwnRole } from "@/features/profiles/infrastructure/supabase-profile-reader";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { needsOnboarding } from "../domain/questionnaire";
import { createSupabaseOnboardingRepository } from "../infrastructure/supabase-onboarding-repository";

export const ONBOARDING_PATH = "/app/onboarding";

async function signedInUser() {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (typeof userId !== "string") {
    redirect(LOGIN_PATH);
  }
  return { supabase, userId };
}

// The questionnaire page: anyone with an enrollment who has not answered it yet may answer it,
// staff included (they are never sent there, but staff testing the student app need a routine).
// Storage failures throw.
export async function canAnswerOnboarding(): Promise<boolean> {
  const { supabase, userId } = await signedInUser();
  const status = await createSupabaseOnboardingRepository(supabase).readStatus(userId);
  return status.hasEnrollment && !status.hasAnswers;
}

// S1: whether the signed-in user must answer the onboarding now. Sends a visitor without a
// session to login. Storage failures throw, so nobody skips it silently. Memoized per request:
// a page calls `requireOnboarded` from each of its sections (the four sections of Today).
export const isOnboardingDue = cache(async (): Promise<boolean> => {
  const { supabase, userId } = await signedInUser();
  const role = await readOwnRole(supabase, userId);
  if (role && isStaff(role)) return false;
  const status = await createSupabaseOnboardingRepository(supabase).readStatus(userId);
  return needsOnboarding({ isStaff: false, ...status });
});

// For student pages other than the purchase flow and the onboarding itself: sends her to the
// onboarding while it is due. Call it in each page (layouts do not rerun on navigation).
export async function requireOnboarded(): Promise<void> {
  if (await isOnboardingDue()) {
    redirect(ONBOARDING_PATH);
  }
}
