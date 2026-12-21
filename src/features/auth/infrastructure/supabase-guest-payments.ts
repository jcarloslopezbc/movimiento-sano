import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

// Links a paid guest purchase to the account that signs in with the payment email
// (odd/tasks/app-launch-sale.md T3): the database links by email and grants the enrollment
// through the same `grant_payment` rule of a signed-in purchase. Never blocks the sign-in.

// Safe with any client; logs instead of throwing.
export async function claimGuestPayments(supabase: SupabaseClient): Promise<void> {
  try {
    const { error } = await supabase.rpc("claim_guest_payments");
    if (error) console.error("Could not claim the guest payments of the account", error.message);
  } catch (error) {
    console.error("Could not claim the guest payments of the account", error instanceof Error ? error.message : error);
  }
}

// After a successful sign-in (a session now exists): claims with the user's session client.
export async function claimGuestPaymentsAfterSignIn(): Promise<void> {
  try {
    await claimGuestPayments(await createServerSupabase());
  } catch (error) {
    console.error("Could not claim the guest payments of the account", error instanceof Error ? error.message : error);
  }
}
