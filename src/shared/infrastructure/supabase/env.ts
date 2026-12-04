import { z } from "zod";

// Read at runtime (not NEXT_PUBLIC_*) so one Docker image serves every environment.
// The server passes these public values to `createBrowserSupabase` via props.
const schema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
});

export type SupabaseEnv = {
  url: string;
  publishableKey: string;
};

export function readSupabaseEnv(
  source: Record<string, string | undefined> = process.env,
): SupabaseEnv {
  const result = schema.safeParse({
    SUPABASE_URL: source.SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY: source.SUPABASE_PUBLISHABLE_KEY,
  });

  if (!result.success) {
    const fields = [
      ...new Set(result.error.issues.map((issue) => String(issue.path[0]))),
    ];
    throw new Error(
      `Invalid or missing Supabase environment variables: ${fields.join(", ")}`,
    );
  }

  return {
    url: result.data.SUPABASE_URL,
    publishableKey: result.data.SUPABASE_PUBLISHABLE_KEY,
  };
}

// Optional, server-only. A dedicated secret API key used only for Supabase Auth calls (the
// auth client in server.ts and the proxy's session refresh in session.ts) to forward the
// student's IP. It bypasses Row Level Security, so data queries never use it.
export function readSupabaseAuthSecretKey(
  source: Record<string, string | undefined> = process.env,
): string | undefined {
  const value = source.SUPABASE_AUTH_SECRET_KEY;
  if (!value) return undefined;
  if (!value.startsWith("sb_secret_")) {
    throw new Error(
      "Invalid SUPABASE_AUTH_SECRET_KEY: use a secret API key (sb_secret_...), the only kind Supabase accepts for IP forwarding",
    );
  }
  return value;
}

// Server-only secret API key for the few server paths that act without a signed-in student
// (the Stripe webhook records a payment). It bypasses Row Level Security: never expose it, and
// use it only through `createServiceSupabase`.
export function readSupabaseSecretKey(
  source: Record<string, string | undefined> = process.env,
): string {
  const value = source.SUPABASE_SECRET_KEY;
  if (!value?.startsWith("sb_secret_")) {
    throw new Error("Invalid or missing SUPABASE_SECRET_KEY: use a secret API key (sb_secret_...)");
  }
  return value;
}
