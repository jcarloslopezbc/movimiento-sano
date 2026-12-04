import type { OnboardingField, OnboardingInput } from "../domain/questionnaire";

// What the onboarding form shows after its Server Action: a general message, one error per
// field and the answers she gave (React resets the form after an action).
export type OnboardingState = {
  message?: string;
  errors?: Partial<Record<OnboardingField, string>>;
  values?: OnboardingInput;
};

export const INITIAL_ONBOARDING_STATE: OnboardingState = {};

export function readOnboardingInput(formData: FormData): OnboardingInput {
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  return {
    goal: text("goal"),
    environment: text("environment"),
    level: text("level"),
    postpartumStatus: text("postpartumStatus"),
    conditions: formData.getAll("conditions").filter((value): value is string => typeof value === "string"),
    acceptDisclaimer: text("acceptDisclaimer"),
    acceptPrivacy: text("acceptPrivacy"),
  };
}
