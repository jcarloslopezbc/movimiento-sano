import type { SupabaseClient } from "@supabase/supabase-js";

type Result = { data: unknown; error: { code?: string; message: string } | null };
export type FakeCall = { method: string; args: unknown[] };

// A chainable, awaitable stand-in for the Supabase query builder: every call is recorded and the
// chain resolves to the given result, whichever method ends it.
export function fakeSupabase(result: Result) {
  const calls: FakeCall[] = [];
  const chain: Record<string, unknown> = {
    then: (resolve: (value: Result) => unknown) => resolve(result),
  };
  const record = (method: string) => (...args: unknown[]) => {
    calls.push({ method, args });
    return chain;
  };
  for (const method of ["select", "insert", "update", "eq", "order", "single", "maybeSingle", "from", "rpc"]) {
    chain[method] = record(method);
  }
  return { client: chain as unknown as SupabaseClient, calls };
}
