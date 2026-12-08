import { parseDisplayName } from "@/features/auth/domain/credentials";

import { allowedTimezones } from "../domain/timezone";

export type ProfileStore = {
  readTimezone(userId: string): Promise<string | null>;
  save(userId: string, profile: { displayName: string; timezone: string }): Promise<void>;
};

export const PROFILE_MESSAGES = {
  saved: "Guardamos tu perfil.",
  invalidName: "Escribe tu nombre (máximo 80 caracteres).",
  invalidTimezone: "Elige una zona horaria de la lista.",
  failed: "No pudimos guardar tu perfil. Inténtalo de nuevo en unos minutos.",
} as const;

export type UpdateProfileResult =
  | { status: "saved"; message: string }
  | { status: "invalid" | "error"; message: string };

// The student edits her own name and time zone. The name follows the sign-up rule; the zone must be
// one of the offered options (the stored one included, so an unusual zone is never forced to change).
export async function updateProfile(
  store: ProfileStore,
  userId: string,
  input: { name: string; timezone: string },
): Promise<UpdateProfileResult> {
  const name = parseDisplayName(input.name);
  if (!name.ok) return { status: "invalid", message: PROFILE_MESSAGES.invalidName };
  try {
    const stored = (await store.readTimezone(userId)) ?? "";
    if (!allowedTimezones(stored).some((option) => option.value === input.timezone)) {
      return { status: "invalid", message: PROFILE_MESSAGES.invalidTimezone };
    }
    await store.save(userId, { displayName: name.value, timezone: input.timezone });
    return { status: "saved", message: PROFILE_MESSAGES.saved };
  } catch (error) {
    console.error("Could not save the profile", error instanceof Error ? error.message : error);
    return { status: "error", message: PROFILE_MESSAGES.failed };
  }
}
