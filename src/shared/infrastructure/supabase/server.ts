import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { readSupabaseEnv } from "./env";

// For Server Components, Server Actions and Route Handlers.
export async function createServerSupabase() {
  // Read cookies first: it marks the caller as dynamic, so prerendering never needs the runtime env.
  const cookieStore = await cookies();
  const { url, publishableKey } = readSupabaseEnv();

  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Called from a Server Component: cookies are read-only there.
          // Safe to ignore because src/proxy.ts refreshes the session.
        }
      },
    },
  });
}
