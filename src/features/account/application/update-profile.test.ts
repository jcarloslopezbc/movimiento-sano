import { describe, expect, it, vi } from "vitest";

import { PROFILE_MESSAGES, updateProfile, type ProfileStore } from "./update-profile";

function store(overrides: Partial<ProfileStore> = {}): ProfileStore {
  return {
    readTimezone: vi.fn(async () => "America/Mexico_City"),
    save: vi.fn(async () => {}),
    ...overrides,
  };
}

describe("updateProfile", () => {
  it("saves the trimmed name and an allowed zone", async () => {
    const profiles = store();
    const result = await updateProfile(profiles, "user-1", { name: "  Ana López  ", timezone: "America/Tijuana" });
    expect(result).toEqual({ status: "saved", message: PROFILE_MESSAGES.saved });
    expect(profiles.save).toHaveBeenCalledWith("user-1", { displayName: "Ana López", timezone: "America/Tijuana" });
  });

  it("refuses an empty or too long name without saving", async () => {
    const profiles = store();
    for (const name of ["   ", "a".repeat(81)]) {
      const result = await updateProfile(profiles, "user-1", { name, timezone: "America/Mexico_City" });
      expect(result).toEqual({ status: "invalid", message: "Escribe tu nombre (máximo 80 caracteres)." });
    }
    expect(profiles.save).not.toHaveBeenCalled();
  });

  it("refuses a zone outside the four options and the stored one", async () => {
    const profiles = store();
    const result = await updateProfile(profiles, "user-1", { name: "Ana", timezone: "Europe/Madrid" });
    expect(result.status).toBe("invalid");
    expect(profiles.save).not.toHaveBeenCalled();
  });

  it("accepts the stored zone even when it is not one of the four", async () => {
    const profiles = store({ readTimezone: vi.fn(async () => "America/Bogota") });
    const result = await updateProfile(profiles, "user-1", { name: "Ana", timezone: "America/Bogota" });
    expect(result.status).toBe("saved");
  });

  it("reports a storage failure with the generic message", async () => {
    const profiles = store({ save: vi.fn(async () => { throw new Error("boom"); }) });
    const result = await updateProfile(profiles, "user-1", { name: "Ana", timezone: "America/Cancun" });
    expect(result).toEqual({
      status: "error",
      message: "No pudimos guardar tu perfil. Inténtalo de nuevo en unos minutos.",
    });
  });
});
