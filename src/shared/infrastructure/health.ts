import { readSupabaseAuthSecretKey, readSupabaseEnv } from "./supabase/env";

export type HealthResult = { healthy: true } | { healthy: false; reason: string };

// Readiness: a deploy with missing configuration must report unhealthy, not ok.
export function checkHealth(
  source: Record<string, string | undefined> = process.env,
): HealthResult {
  try {
    readSupabaseEnv(source);
    readSupabaseAuthSecretKey(source);
    return { healthy: true };
  } catch (error) {
    return { healthy: false, reason: (error as Error).message };
  }
}
