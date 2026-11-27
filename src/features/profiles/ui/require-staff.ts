import "server-only";

import { redirect } from "next/navigation";

import { LOGIN_PATH } from "@/features/auth/domain/route-guard";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { isStaff, type Role } from "../domain/role";
import { readOwnRole } from "../infrastructure/supabase-profile-reader";

// For admin pages: lets coach and admin through, sends students to the app and visitors
// without a session to login. Call it in each page (layouts do not rerun on navigation).
export async function requireStaff(): Promise<{ email: string; role: Role }> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (typeof userId !== "string") {
    redirect(LOGIN_PATH);
  }
  const role = await readOwnRole(supabase, userId);
  if (!role || !isStaff(role)) {
    redirect("/app");
  }
  const email = typeof data?.claims.email === "string" ? data.claims.email : "";
  return { email, role };
}
