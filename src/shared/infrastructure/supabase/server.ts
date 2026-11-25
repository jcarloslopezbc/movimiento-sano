import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";

import { clientIpFrom, supabaseAuthCredentials } from "./auth-credentials";
import { readSupabaseAuthSecretKey, readSupabaseEnv } from "./env";

type CookieStore = Awaited<ReturnType<typeof cookies>>;

function cookieAdapter(cookieStore: CookieStore) {
  return {
    getAll() {
      return cookieStore.getAll();
    },
    setAll(cookiesToSet: { name: string; value: string; options?: object }[]) {
      try {
        cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
      } catch {
        // Called from a Server Component: cookies are read-only there.
        // Safe to ignore because src/proxy.ts refreshes the session.
      }
    },
  };
}

// For Server Components, Server Actions and Route Handlers. Data queries go through
// this client: it uses the publishable key, so Row Level Security applies.
export async function createServerSupabase() {
  // Read cookies first: it marks the caller as dynamic, so prerendering never needs the runtime env.
  const cookieStore = await cookies();
  const { url, publishableKey } = readSupabaseEnv();

  return createServerClient(url, publishableKey, { cookies: cookieAdapter(cookieStore) });
}

// Only for Supabase Auth calls made for a visitor (login, codes, password). When
// SUPABASE_AUTH_SECRET_KEY is set it forwards the visitor's IP, so Supabase rate-limits
// each student instead of the app server. Never use it for data queries: the secret
// key bypasses Row Level Security.
export async function createAuthServerSupabase() {
  const cookieStore = await cookies();
  const headerStore = await headers();
  const { url, publishableKey } = readSupabaseEnv();
  const credentials = supabaseAuthCredentials(
    publishableKey,
    readSupabaseAuthSecretKey(),
    clientIpFrom(headerStore.get("x-forwarded-for")),
  );

  return createServerClient(url, credentials.key, {
    cookies: cookieAdapter(cookieStore),
    global: { headers: credentials.headers },
  });
}
