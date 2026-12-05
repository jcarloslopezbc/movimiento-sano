import { connection } from "next/server";

import { createResendAlertDigestMailer, readAlertDigestMailEnv } from "@/features/alert-digest/infrastructure/resend-alert-digest-mailer";
import { createSupabaseAlertDigestRepository } from "@/features/alert-digest/infrastructure/supabase-alert-digest-repository";
import { handleAlertsDigest } from "@/features/alert-digest/ui/alerts-digest-handler";
import { createServiceSupabase } from "@/shared/infrastructure/supabase/service";

// Called daily by a Coolify scheduled task (docs/operations/alerts-digest.md) with
// `Authorization: Bearer $CRON_SECRET`. Without CRON_SECRET it refuses everything.
export async function GET(request: Request) {
  await connection();
  return handleAlertsDigest(request, {
    cronSecret: process.env.CRON_SECRET,
    resolve() {
      const env = readAlertDigestMailEnv();
      if (!env) throw new Error("Alerts digest cannot send: set RESEND_API_KEY");
      return { repository: createSupabaseAlertDigestRepository(createServiceSupabase()), mailer: createResendAlertDigestMailer(env) };
    },
  });
}
