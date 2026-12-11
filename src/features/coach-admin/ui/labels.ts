import type { ProgramKind, ProgressionRule } from "@/features/program/domain/program";
import type { GoalTag, IntensityType } from "@/features/program/domain/day-exercise";
import type { LibraryCategory } from "@/features/program/domain/library";
import type { TrainingEnvironment, TrainingLevel } from "@/features/program/domain/routine";

// Spanish names the coach sees for the database enums.
export const PROGRAM_KIND_LABELS: Record<ProgramKind, string> = {
  annual_guide: "Guía anual",
  core_sano: "Core sano",
  mujer_fuerte: "Mujer fuerte",
};

export const PROGRESSION_RULE_LABELS: Record<ProgressionRule, string> = {
  single_variable: "Una sola variable",
  fatigue_gate: "Freno por fatiga",
  technique_first: "Técnica primero",
  weekly_wave: "Ola semanal",
  load_priority: "Prioridad de carga",
  volume_priority: "Prioridad de volumen",
  deload: "Descarga",
};

export const ENVIRONMENT_LABELS: Record<TrainingEnvironment, string> = {
  gym: "Gimnasio",
  home: "Casa",
};

export const LEVEL_LABELS: Record<TrainingLevel, string> = {
  basic: "Básico",
  intermediate: "Intermedio",
  advanced: "Avanzado",
};

// A routine without a level serves every level.
export const ALL_LEVELS_LABEL = "Todos los niveles";

export const LIBRARY_CATEGORY_LABELS: Record<LibraryCategory, string> = {
  hypopressive: "Hipopresivos",
  mobility: "Movilidad articular",
  core_girdle: "Faja abdominal y suelo pélvico",
  therapeutic: "Terapéuticos",
};

export const INTENSITY_TYPE_LABELS: Record<IntensityType, string> = {
  rpe: "RPE",
  rir: "RIR",
  pct_rm: "% RM",
};

export const GOAL_TAG_LABELS: Record<GoalTag, string> = {
  strength: "Fuerza",
  hypertrophy: "Hipertrofia",
};

export function options<K extends string>(labels: Record<K, string>) {
  return (Object.keys(labels) as K[]).map((value) => ({ value, label: labels[value] }));
}

// Payments and enrollments (E3), as staff read them.
export const PAYMENT_STATUS_LABELS = {
  pending: "Pendiente",
  paid: "Pagado",
  failed: "Fallido o rechazado",
  unfulfilled: "Por reembolsar",
} as const;

export const PAYMENT_PROVIDER_LABELS = { stripe: "Tarjeta", transfer: "Transferencia" } as const;

export const ENROLLMENT_STATUS_LABELS = {
  pending: "Pendiente",
  active: "Activa",
  paused: "Pausada",
  expired: "Vencida",
  refunded: "Reembolsada",
} as const;

export const ENROLLMENT_SOURCE_LABELS = { stripe: "Tarjeta", transfer: "Transferencia", manual: "Manual", membership: "Membresía" } as const;
