export const MAX_MODEL_ID = 200;

// OpenRouter ids look like `vendor/model` with an optional `:variant` (for example `:free`).
const MODEL_ID = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*(:[a-z0-9._-]+)?$/i;

export type ModelParse = { ok: true; value: string } | { ok: false; message: string };

export function parseAssistantModel(raw: string): ModelParse {
  const value = raw.trim();
  if (!value) return { ok: false, message: "Escribe el ID del modelo." };
  if (value.length > MAX_MODEL_ID) return { ok: false, message: `El ID es demasiado largo (máximo ${MAX_MODEL_ID} caracteres).` };
  if (!MODEL_ID.test(value)) return { ok: false, message: "Usa el formato proveedor/modelo, por ejemplo nvidia/nemotron-3-ultra-550b-a55b:free." };
  return { ok: true, value };
}
