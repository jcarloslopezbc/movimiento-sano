import "server-only";

import { requireStaff } from "@/features/profiles/ui/require-staff";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import type { BroadcastRepository } from "../application/ports";
import { createSupabaseBroadcastRepository } from "./supabase-broadcast-repository";

// The repository of the signed-in staff member: the session client keeps her reads inside the
// staff RLS and her inserts on her own created_by (requireStaff redirects anyone else first).
export async function staffBroadcastRepository(): Promise<BroadcastRepository> {
  await requireStaff();
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const staffId = typeof data?.claims.sub === "string" ? data.claims.sub : "";
  return createSupabaseBroadcastRepository(supabase, staffId);
}
