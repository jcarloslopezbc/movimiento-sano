import "server-only";

import { createClient } from "@supabase/supabase-js";

import { readSupabaseEnv, readSupabaseSecretKey } from "./env";

// For server paths with no signed-in student, such as the Stripe webhook. It uses the secret key,
// so Row Level Security does NOT apply: call only fixed, reviewed functions with it, never
// pass it request data as a query. No session is kept.
export function createServiceSupabase() {
  const { url } = readSupabaseEnv();
  return createClient(url, readSupabaseSecretKey(), { auth: { persistSession: false, autoRefreshToken: false } });
}
