import type { ProgramKind, ProgressionRule } from "@/features/program/domain/program";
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

export function options<K extends string>(labels: Record<K, string>) {
  return (Object.keys(labels) as K[]).map((value) => ({ value, label: labels[value] }));
}
