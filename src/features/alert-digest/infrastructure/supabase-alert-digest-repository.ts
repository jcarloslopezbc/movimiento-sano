import type { SupabaseClient } from "@supabase/supabase-js";

import type { AlertDigestRepository, DigestClaim } from "../application/ports";

// Pass the service client: both functions are callable by the service role only.
export function createSupabaseAlertDigestRepository(supabase: SupabaseClient): AlertDigestRepository {
  return {
    async claim() {
      const { data, error } = await supabase.rpc("claim_alert_digest");
      if (error) throw new Error(`Could not claim the alert digest: ${error.message}`, { cause: error });
      const claim = data as DigestClaim | null;
      if (!claim || !Array.isArray(claim.alerts) || !Array.isArray(claim.recipients)) throw new Error("claim_alert_digest returned an unexpected shape");
      return claim;
    },
    async release({ previous, claimed }) {
      const { error } = await supabase.rpc("release_alert_digest", { previous, claimed });
      if (error) throw new Error(`Could not release the alert digest: ${error.message}`, { cause: error });
    },
  };
}
