import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { AlreadyAnsweredError, type OnboardingRepository } from "../application/ports";

// Student client: RLS lets her read her own enrollments and answers and insert her answers once
// (supabase/migrations/20261204160000_onboarding_answers.sql). The acceptance stamps are set by
// the database.
export function createSupabaseOnboardingRepository(supabase: SupabaseClient): OnboardingRepository {
  return {
    async readStatus(userId) {
      const [enrollments, answers] = await Promise.all([
        supabase.from("enrollments").select("id").eq("user_id", userId).limit(1),
        supabase.from("onboarding_answers").select("user_id").eq("user_id", userId).maybeSingle(),
      ]);
      if (enrollments.error) throw new Error(`Could not read the enrollments: ${enrollments.error.message}`, { cause: enrollments.error });
      if (answers.error) throw new Error(`Could not read the onboarding answers: ${answers.error.message}`, { cause: answers.error });
      return { hasEnrollment: enrollments.data.length > 0, hasAnswers: answers.data !== null };
    },

    async saveAnswers(userId, answers) {
      const { error } = await supabase.from("onboarding_answers").insert({
        user_id: userId,
        goal: answers.goal,
        environment: answers.environment,
        level: answers.level,
        postpartum_status: answers.postpartumStatus,
        conditions: answers.conditions,
        legal_version: answers.legalVersion,
      });
      if (error?.code === "23505") throw new AlreadyAnsweredError();
      if (error) throw new Error(`Could not save the onboarding answers: ${error.message}`, { cause: error });
    },
  };
}
