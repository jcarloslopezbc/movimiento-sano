import { describe, expect, it } from "vitest";

import { readSupabaseAuthSecretKey, readSupabaseEnv, readSupabaseSecretKey } from "./env";

describe("readSupabaseEnv", () => {
  it("returns the Supabase URL and publishable key", () => {
    const env = readSupabaseEnv({
      SUPABASE_URL: "https://whlwseelcddbssdxicde.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
    });

    expect(env).toEqual({
      url: "https://whlwseelcddbssdxicde.supabase.co",
      publishableKey: "sb_publishable_test",
    });
  });

  it("names every missing variable in the error", () => {
    expect(() => readSupabaseEnv({})).toThrow(
      /SUPABASE_URL.*SUPABASE_PUBLISHABLE_KEY/,
    );
  });

  it("names only the empty variable when the key is blank", () => {
    let message = "";
    try {
      readSupabaseEnv({
        SUPABASE_URL: "https://whlwseelcddbssdxicde.supabase.co",
        SUPABASE_PUBLISHABLE_KEY: "",
      });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain("SUPABASE_PUBLISHABLE_KEY");
    expect(message).not.toContain("SUPABASE_URL");
  });

  it("rejects a URL that is not valid", () => {
    expect(() =>
      readSupabaseEnv({
        SUPABASE_URL: "not-a-url",
        SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
      }),
    ).toThrow(/SUPABASE_URL/);
  });
});

describe("readSupabaseAuthSecretKey", () => {
  it("is optional", () => {
    expect(readSupabaseAuthSecretKey({})).toBeUndefined();
    expect(readSupabaseAuthSecretKey({ SUPABASE_AUTH_SECRET_KEY: "" })).toBeUndefined();
  });

  it("returns a secret API key", () => {
    expect(readSupabaseAuthSecretKey({ SUPABASE_AUTH_SECRET_KEY: "sb_secret_abc" })).toBe(
      "sb_secret_abc",
    );
  });

  it("rejects other keys, which Supabase does not accept for IP forwarding", () => {
    expect(() =>
      readSupabaseAuthSecretKey({ SUPABASE_AUTH_SECRET_KEY: "sb_publishable_abc" }),
    ).toThrow(/SUPABASE_AUTH_SECRET_KEY/);
  });
});

describe("readSupabaseSecretKey", () => {
  it("returns a secret API key and refuses a missing or non-secret one", () => {
    expect(readSupabaseSecretKey({ SUPABASE_SECRET_KEY: "sb_secret_test" })).toBe("sb_secret_test");
    expect(() => readSupabaseSecretKey({})).toThrow(/SUPABASE_SECRET_KEY/);
    expect(() => readSupabaseSecretKey({ SUPABASE_SECRET_KEY: "sb_publishable_test" })).toThrow(/SUPABASE_SECRET_KEY/);
  });
});
