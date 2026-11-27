import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { parseRole, type Role } from "../domain/role";

// Reads the signed-in user's role from `profiles` (RLS lets each user read their own row).
// Read on every request, so a role change applies without signing in again.
export async function readOwnRole(supabase: SupabaseClient, userId: string): Promise<Role | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    throw new Error(`Could not read the profile role: ${error.message}`, { cause: error });
  }
  return parseRole(data?.role);
}
