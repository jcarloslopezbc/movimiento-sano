import type { OnboardingAnswers } from "../domain/questionnaire";

// What the onboarding use cases need from storage (Supabase in production, student client).
// Reads and writes throw when storage fails.
export interface OnboardingRepository {
  // Whether the signed-in student has any enrollment (any status) and has already answered.
  readStatus(userId: string): Promise<{ hasEnrollment: boolean; hasAnswers: boolean }>;
  // Saves her answers once; throws `AlreadyAnsweredError` when she had already answered.
  saveAnswers(userId: string, answers: OnboardingAnswers): Promise<void>;
}

export class AlreadyAnsweredError extends Error {
  constructor() {
    super("The onboarding was already answered");
    this.name = "AlreadyAnsweredError";
  }
}
