import { createBrowserClient } from "@supabase/ssr";

import type { SupabaseEnv } from "./env";

// For Client Components. The server reads the env at runtime and passes it as props.
export function createBrowserSupabase({ url, publishableKey }: SupabaseEnv) {
  return createBrowserClient(url, publishableKey);
}
