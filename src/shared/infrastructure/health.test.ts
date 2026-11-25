import { describe, expect, it } from "vitest";

import { checkHealth } from "./health";

const validEnv = {
  SUPABASE_URL: "https://whlwseelcddbssdxicde.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
};

describe("checkHealth", () => {
  it("is healthy when the configuration is valid", () => {
    expect(checkHealth(validEnv)).toEqual({ healthy: true });
  });

  it("is unhealthy and names the problem when Supabase config is missing", () => {
    const result = checkHealth({});

    expect(result.healthy).toBe(false);
    expect(result.healthy === false && result.reason).toMatch(/SUPABASE_URL/);
  });

  it("is unhealthy when the auth secret key is not a secret API key", () => {
    const result = checkHealth({ ...validEnv, SUPABASE_AUTH_SECRET_KEY: "eyJhbGciOi.legacy" });

    expect(result.healthy).toBe(false);
    expect(result.healthy === false && result.reason).toMatch(/SUPABASE_AUTH_SECRET_KEY/);
  });

  it("is healthy with a valid auth secret key, and without one (it is optional)", () => {
    expect(checkHealth({ ...validEnv, SUPABASE_AUTH_SECRET_KEY: "sb_secret_abc" })).toEqual({
      healthy: true,
    });
    expect(checkHealth(validEnv)).toEqual({ healthy: true });
  });
});
