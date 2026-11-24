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
});
