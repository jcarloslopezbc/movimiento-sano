// The "Perfil activo" tile: where she trains and her level, from her onboarding answers.

const ENVIRONMENT_LABELS: Record<string, string> = { gym: "Gimnasio", home: "Casa" };
const LEVEL_LABELS: Record<string, string> = {
  basic: "Básico",
  intermediate: "Intermedio",
  advanced: "Avanzado",
};

export type ProfileAnswers = { environment: string; level: string };

// Null (tile hidden) without answers or when none of the values has a label.
export function activeProfileLabel(answers: ProfileAnswers | null): string | null {
  if (!answers) return null;
  const parts = [ENVIRONMENT_LABELS[answers.environment], LEVEL_LABELS[answers.level]].filter(
    (part): part is string => Boolean(part),
  );
  return parts.length > 0 ? parts.join(" · ") : null;
}

// Decorative avatar text: initials of the first two words of her name, else the email's first letter.
export function initialsOf(name: string, email = ""): string {
  const words = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  const source = words.length > 0 ? words.map((word) => [...word][0]).join("") : [...email.trim()][0];
  return source ? source.toLocaleUpperCase("es-MX") : "?";
}
