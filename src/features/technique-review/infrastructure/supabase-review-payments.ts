import type { SupabaseClient } from "@supabase/supabase-js";

import type { ReviewPaymentRecorder } from "@/features/enrollment/application/ports";

// Records a paid review through record_technique_review_payment (service role only; idempotent per
// Checkout Session). Throws on failure so the webhook answers 5xx and Stripe retries.
export function createReviewPaymentRecorder(service: SupabaseClient): ReviewPaymentRecorder {
  return {
    async recordReviewPayment({ sessionId, userId, amountCents }) {
      const { error } = await service.rpc("record_technique_review_payment", {
        session_id: sessionId,
        buyer: userId,
        amount_cents: amountCents,
      });
      if (error) throw new Error(`Could not record the review payment (${error.code})`);
    },
  };
}
