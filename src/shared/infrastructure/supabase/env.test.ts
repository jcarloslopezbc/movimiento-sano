import { describe, expect, it } from "vitest";

import { readSupabaseEnv } from "./env";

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
