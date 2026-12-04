import { parseOnboardingAnswers, type OnboardingField, type OnboardingInput } from "../domain/questionnaire";
import { AlreadyAnsweredError, type OnboardingRepository } from "./ports";

export type SubmitOnboardingResult =
  | { status: "saved" }
  | { status: "invalid"; errors: Partial<Record<OnboardingField, string>> }
  | { status: "unauthenticated" }
  | { status: "unavailable" };

// A signed-in student sends the questionnaire with both acceptances (S2, S4). Answering twice
// (a double submit) counts as done: her first answers stay.
export async function submitOnboarding(
  deps: { repository: OnboardingRepository },
  request: { userId: string | null; input: OnboardingInput },
): Promise<SubmitOnboardingResult> {
  if (!request.userId) return { status: "unauthenticated" };
  const parsed = parseOnboardingAnswers(request.input);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  try {
    await deps.repository.saveAnswers(request.userId, parsed.value);
    return { status: "saved" };
  } catch (error) {
    if (error instanceof AlreadyAnsweredError) return { status: "saved" };
    console.error("Could not save the onboarding answers", error);
    return { status: "unavailable" };
  }
}
