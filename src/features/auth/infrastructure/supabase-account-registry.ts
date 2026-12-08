import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { AccountRegistry } from "../application/ports";

// Accounts from the sign-up form, created with the admin API (secret key; public sign-up stays off
// in Supabase). The email is marked confirmed: only the emailed code gives a session, so owning the
// inbox is still proven before anyone signs in. The profiles trigger reads `display_name`.
export function createSupabaseAccountRegistry(admin: SupabaseClient): AccountRegistry {
  return {
    async createAccount(email, displayName) {
      const { error } = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { display_name: displayName } });
      if (!error) return "created";
      if (error.code === "email_exists") return "exists";
      console.error("Supabase Auth could not create an account", { code: error.code, status: error.status });
      return "unavailable";
    },
  };
}
