// Onboarding questionnaire (odd/tasks/e4-onboarding.md S1, S2): its options, the pure parser of
// a submitted form and the rule that decides when a student must answer it. The database
// refuses the same out-of-list values (supabase/migrations/20261204160000_onboarding_answers.sql).

export type Option<T extends string> = { value: T; label: string };

export const GOALS = [
  { value: "strength", label: "Fuerza" },
  { value: "muscle_gain", label: "Ganar músculo" },
  { value: "fat_loss", label: "Perder grasa" },
  { value: "recomposition", label: "Recomposición" },
] as const satisfies readonly Option<string>[];

export const ENVIRONMENTS = [
  { value: "gym", label: "Gym" },
  { value: "home", label: "Casa" },
] as const satisfies readonly Option<string>[];

export const LEVELS = [
  { value: "basic", label: "Básico" },
  { value: "intermediate", label: "Intermedio" },
  { value: "advanced", label: "Avanzado" },
] as const satisfies readonly Option<string>[];

export const POSTPARTUM_STATUSES = [
  { value: "no", label: "No" },
  { value: "under_6_months", label: "Sí, menos de 6 meses" },
  { value: "over_6_months", label: "Sí, más de 6 meses" },
] as const satisfies readonly Option<string>[];

// The library's condition tags, so later epics can suggest the matching videos.
export const CONDITIONS = [
  "Dolor de espalda",
  "Dolor lumbar",
  "Fascitis plantar",
  "Hipercifosis",
  "Mano y muñeca",
  "Rodilla",
  "SX piramidal",
  "Tobillo",
  "Valgo de rodilla",
] as const;

// Version of the health disclaimer and privacy notice drafts (pending legal review). Change it
// whenever their text changes, so each row tells which version the student accepted.
export const LEGAL_VERSION = "draft-2026-12-04";

export type Goal = (typeof GOALS)[number]["value"];
export type Environment = (typeof ENVIRONMENTS)[number]["value"];
export type Level = (typeof LEVELS)[number]["value"];
export type PostpartumStatus = (typeof POSTPARTUM_STATUSES)[number]["value"];
export type Condition = (typeof CONDITIONS)[number];

export type OnboardingAnswers = {
  goal: Goal;
  environment: Environment;
  level: Level;
  postpartumStatus: PostpartumStatus;
  conditions: Condition[];
  legalVersion: string;
};

// Raw form values: one string per single choice ("" when missing), the checked conditions, and
// "on" for a ticked acceptance box.
export type OnboardingInput = {
  goal: string;
  environment: string;
  level: string;
  postpartumStatus: string;
  conditions: string[];
  acceptDisclaimer: string;
  acceptPrivacy: string;
};

export type OnboardingField = keyof OnboardingInput;

export type OnboardingParseResult =
  | { ok: true; value: OnboardingAnswers }
  | { ok: false; errors: Partial<Record<OnboardingField, string>> };

function pick<T extends string>(options: readonly Option<T>[], value: string): T | null {
  return options.find((option) => option.value === value)?.value ?? null;
}

function isCondition(value: string): value is Condition {
  return (CONDITIONS as readonly string[]).includes(value);
}

export function parseOnboardingAnswers(input: OnboardingInput): OnboardingParseResult {
  const goal = pick(GOALS, input.goal);
  const environment = pick(ENVIRONMENTS, input.environment);
  const level = pick(LEVELS, input.level);
  const postpartumStatus = pick(POSTPARTUM_STATUSES, input.postpartumStatus);
  const errors: Partial<Record<OnboardingField, string>> = {};

  if (!goal) errors.goal = "Elige tu objetivo.";
  if (!environment) errors.environment = "Elige dónde entrenas.";
  if (!level) errors.level = "Elige tu nivel.";
  if (!postpartumStatus) errors.postpartumStatus = "Elige una opción.";
  if (!input.conditions.every(isCondition)) errors.conditions = "Elige solo opciones de la lista.";
  if (input.acceptDisclaimer !== "on") errors.acceptDisclaimer = "Acepta el deslinde de salud para continuar.";
  if (input.acceptPrivacy !== "on") errors.acceptPrivacy = "Acepta el aviso de privacidad para continuar.";

  if (!goal || !environment || !level || !postpartumStatus || Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    value: {
      goal,
      environment,
      level,
      postpartumStatus,
      conditions: [...new Set(input.conditions.filter(isCondition))],
      legalVersion: LEGAL_VERSION,
    },
  };
}

// S1: after her first purchase (any enrollment) a student answers once; staff never do.
export function needsOnboarding(state: { isStaff: boolean; hasEnrollment: boolean; hasAnswers: boolean }): boolean {
  return !state.isStaff && state.hasEnrollment && !state.hasAnswers;
}
