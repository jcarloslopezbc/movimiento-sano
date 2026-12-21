import type { SaveResult } from "@/features/program/application/edit-program";
import type { FieldProblem } from "@/features/program/domain/program";

// What a CMS form shows after its Server Action: an overall message, one message per field and
// the values the coach typed (React resets the form after an action, so they come back here).
export type FormState = {
  status: "idle" | "saved" | "error";
  message?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
};

export const IDLE: FormState = { status: "idle" };

type Entity = "program" | "block" | "week" | "template" | "day" | "mapping" | "exercise" | "library" | "category" | "dayExercise" | "offer";

const REQUIRED = "Este campo es obligatorio.";
const CHOOSE = "Elige una opción de la lista.";
const WHOLE_NUMBER = "Usa un número entero.";

// Messages per field; `blockPosition` and `weekPosition` are the `position` of each entity.
const FIELD_MESSAGES: Record<string, Partial<Record<FieldProblem, string>>> = {
  slug: { invalid: "Usa minúsculas, números y guiones (por ejemplo guia-anual)." },
  categoryIds: { required: "Elige al menos una categoría.", invalid: "Revisa las categorías elegidas." },
  monthsPerPeriod: { invalid: WHOLE_NUMBER, out_of_range: "Elige de 1 a 12 bloques." },
  weeksPerBlock: { invalid: "Elige 4 u 8 semanas por bloque.", out_of_range: "Elige 4 u 8 semanas por bloque." },
  periods: { invalid: WHOLE_NUMBER, out_of_range: "Elige menos periodos de los que tiene el programa, o déjalo vacío para todo el programa." },
  priceMxn: {
    invalid: "Usa un precio en pesos con máximo dos decimales (por ejemplo 990 o 990.50).",
    out_of_range: "El precio es demasiado alto.",
  },
  promoPriceMxn: {
    required: "Escribe también el precio de lanzamiento, o deja vacíos los dos campos.",
    invalid: "Usa un precio en pesos con máximo dos decimales (por ejemplo 899).",
    out_of_range: "El precio de lanzamiento debe ser menor que el precio regular.",
  },
  promoUntil: {
    required: "Escribe también hasta cuándo vale, o deja vacíos los dos campos.",
    invalid: "Usa una fecha real con el formato AAAA-MM-DD (por ejemplo 2026-12-31).",
  },
  accessMonths: { invalid: WHOLE_NUMBER, out_of_range: "Debe estar entre 1 y 60 meses." },
  exerciseId: { invalid: CHOOSE },
  alternativeExerciseId: { invalid: "Elige otro ejercicio de la lista, distinto del principal." },
  setsScheme: {
    invalid: "Escribe objetivo×series separadas con + (por ejemplo 15×1 @50% + 10-15×3, máx×3, 30s×3 o 20min).",
    out_of_range: "Usa de 1 a 99 series y hasta 999 repeticiones, 3600 segundos o 600 minutos; un rango termina arriba de su inicio.",
  },
  restSeconds: { invalid: WHOLE_NUMBER, out_of_range: "Debe estar entre 0 y 3600 segundos." },
  restSecondsMax: { invalid: WHOLE_NUMBER, out_of_range: "Debe ser mayor que el descanso y no pasar de 3600 segundos." },
  intensityType: { invalid: CHOOSE },
  intensityValue: {
    invalid: "RPE admite un decimal (por ejemplo 7.5); RIR, un número entero.",
    out_of_range: "RPE va de 1 a 10, RIR de 0 a 10 y % RM de 1 a 100.",
  },
  intensityValueMax: {
    invalid: "RPE admite un decimal (por ejemplo 9.5); RIR, un número entero.",
    out_of_range: "Debe ser mayor que el valor de intensidad y estar dentro de su escala.",
  },
  secondIntensityType: { required: "Elige la escala de la segunda intensidad.", invalid: "Elige una escala distinta de la primera intensidad." },
  secondIntensityValue: {
    invalid: "RPE admite un decimal (por ejemplo 7.5); RIR, un número entero.",
    out_of_range: "RPE va de 1 a 10, RIR de 0 a 10 y % RM de 1 a 100.",
  },
  secondIntensityValueMax: {
    invalid: "RPE admite un decimal (por ejemplo 8.5); RIR, un número entero.",
    out_of_range: "Debe ser mayor que el valor de la segunda intensidad y estar dentro de su escala.",
  },
  perSide: { invalid: CHOOSE },
  goalTag: { invalid: CHOOSE },
  progressionRule: { invalid: CHOOSE },
  description: { out_of_range: "Máximo 4000 caracteres." },
  accessMode: { invalid: "Elige cómo dura el acceso." },
  accessFrom: { invalid: "Usa una fecha real con el formato AAAA-MM-DD (por ejemplo 2027-01-15)." },
  durationWeeks: { invalid: WHOLE_NUMBER, out_of_range: "Debe ser al menos 1." },
  blockPosition: { invalid: WHOLE_NUMBER, out_of_range: "Elige un número de 1 en adelante." },
  weekPosition: { invalid: WHOLE_NUMBER, out_of_range: "Elige un número del 1 al número de semanas del bloque." },
  rpeMin: { invalid: "Usa un número con máximo un decimal (por ejemplo 6.5).", out_of_range: "Debe estar entre 1 y 10." },
  rpeMax: {
    invalid: "Usa un número con máximo un decimal (por ejemplo 6.5).",
    out_of_range: "Debe estar entre 1 y 10 y no ser menor que el RPE mínimo.",
  },
  rirTarget: { invalid: WHOLE_NUMBER, out_of_range: "Debe estar entre 0 y 10." },
  fatigueGate: { invalid: WHOLE_NUMBER, out_of_range: "Debe estar entre 1 y 10." },
  environment: { invalid: CHOOSE },
  level: { invalid: CHOOSE },
  coverWeeks: {
    invalid: WHOLE_NUMBER,
    out_of_range: "Debe ser al menos 1 y cubrir las semanas que ya usan sus días y bloques.",
  },
  weekFrom: { invalid: WHOLE_NUMBER, out_of_range: "Debe estar dentro de las semanas de la rutina." },
  weekTo: { invalid: WHOLE_NUMBER, out_of_range: "Debe estar dentro de la rutina y no antes de la semana inicial." },
  dayIndex: { invalid: WHOLE_NUMBER, out_of_range: "Elige un día del 1 al 5." },
  weekOffset: { invalid: WHOLE_NUMBER, out_of_range: "Las semanas del bloque deben caber en la rutina." },
};

export function fieldErrorMessage(field: string, problem: FieldProblem): string {
  if (field === "video" && problem === "required") return "Elige un video de la librería.";
  const specific = FIELD_MESSAGES[field]?.[problem];
  if (problem === "required") return specific ?? REQUIRED;
  return specific ?? "Revisa este valor.";
}

const FAILURES = {
  forbidden: "Solo el equipo puede editar el contenido.",
  not_found: "Ya no existe: alguien más lo borró. Recarga la página.",
  unavailable: "No pudimos guardar. Intenta de nuevo en un momento.",
} as const;

export function toFormState(
  result: SaveResult<Record<string, unknown>, "slug_taken" | "position_taken" | "block_taken" | "periods_taken" | "name_taken">,
  values: Record<string, string>,
  entity: Entity,
): FormState {
  switch (result.status) {
    case "saved":
      return { status: "saved", message: "Guardado." };
    case "invalid": {
      const fieldErrors: Record<string, string> = {};
      for (const [field, problem] of Object.entries(result.errors)) {
        const key = field === "position" ? `${entity}Position` : field;
        fieldErrors[field] = fieldErrorMessage(key, problem as FieldProblem);
      }
      return { status: "error", message: "Revisa los campos marcados.", fieldErrors, values };
    }
    case "slug_taken": {
      const message = "Ya existe un programa con ese identificador.";
      return { status: "error", message, fieldErrors: { slug: message }, values };
    }
    case "position_taken": {
      const message =
        entity === "week" ? "Esa semana ya existe en este bloque." : "Ese número ya está ocupado en este programa.";
      return { status: "error", message, fieldErrors: { position: message }, values };
    }
    case "periods_taken": {
      const message = "Ya hay una oferta con esa cantidad de periodos en este programa.";
      return { status: "error", message, fieldErrors: { periods: message }, values };
    }
    case "name_taken": {
      const message = "Ya existe una categoría con ese nombre.";
      return { status: "error", message, fieldErrors: { name: message }, values };
    }
    case "block_taken": {
      const message = "Ese bloque ya usa esta rutina.";
      return { status: "error", message, fieldErrors: { blockId: message }, values };
    }
    default:
      return { status: "error", message: FAILURES[result.status], values };
  }
}

export const DELETE_MESSAGES = {
  in_use: "No se puede borrar: hay alumnas inscritas en este programa.",
  ...FAILURES,
  unavailable: "No pudimos borrar. Intenta de nuevo en un momento.",
} as const;

export const MOVE_MESSAGES = {
  stale: "Alguien más cambió el orden. Recarga la página e intenta de nuevo.",
  invalid_move: "Ese movimiento no es posible.",
  ...FAILURES,
  unavailable: "No pudimos mover el bloque. Intenta de nuevo en un momento.",
} as const;

// Why a video picked in the Bunny picker cannot be used (attach, or a new library item).
export const VIDEO_PROBLEM_MESSAGES = {
  not_configured: "La librería de videos no está configurada en el servidor (falta BUNNY_STREAM_API_KEY).",
  video_not_found: "Ese video ya no está en la librería de Bunny.",
  not_ready: "Bunny todavía está procesando ese video. Intenta más tarde.",
} as const;
