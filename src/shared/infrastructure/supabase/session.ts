import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { guardRoute } from "@/features/auth/domain/route-guard";

import { internalUrl } from "../internal-url";
import { clientIpFrom, supabaseAuthCredentials } from "./auth-credentials";
import { readSupabaseAuthSecretKey, readSupabaseEnv } from "./env";

// Refreshes the auth session on every matched request (called from src/proxy.ts)
// and redirects between the login page and the protected /app area.
export async function updateSession(request: NextRequest) {
  const { url, publishableKey } = readSupabaseEnv();
  // Session refreshes hit Supabase's per-IP limit too: forward the visitor's IP.
  const credentials = supabaseAuthCredentials(
    publishableKey,
    readSupabaseAuthSecretKey(),
    clientIpFrom(request.headers.get("x-forwarded-for")),
  );
  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, credentials.key, {
    global: { headers: credentials.headers },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
        Object.entries(headers).forEach(([key, value]) =>
          response.headers.set(key, value),
        );
      },
    },
  });

  // Do not run code between createServerClient and getClaims:
  // getClaims validates the JWT and triggers the refresh that calls setAll.
  const { data } = await supabase.auth.getClaims();

  const target = guardRoute({
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    signedIn: Boolean(data?.claims),
  });
  if (!target) return response;

  // Keep the refreshed session cookies on the redirect.
  const redirect = NextResponse.redirect(internalUrl(request, target));
  response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  return redirect;
}
