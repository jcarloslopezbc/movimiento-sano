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
