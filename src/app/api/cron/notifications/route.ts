import { connection } from "next/server";

import { createPushDispatcher, createStaffNoticeSender, createStudentNoticeSender } from "@/features/notification-cron/infrastructure/server-cron-gateways";
import { createSupabaseNotificationCronSource } from "@/features/notification-cron/infrastructure/supabase-notification-cron-source";
import { handleNotificationsCron } from "@/features/notification-cron/ui/notifications-cron-handler";
import { createServiceSupabase } from "@/shared/infrastructure/supabase/service";

// Called every minute by a Coolify scheduled task (docs/operations/notifications.md) with
// `Authorization: Bearer $CRON_SECRET`. Without CRON_SECRET it refuses everything.
export async function GET(request: Request) {
  await connection();
  return handleNotificationsCron(request, {
    cronSecret: process.env.CRON_SECRET,
    resolve() {
      return {
        source: createSupabaseNotificationCronSource(createServiceSupabase()),
        sender: createStaffNoticeSender(),
        studentSender: createStudentNoticeSender(),
        dispatcher: createPushDispatcher(),
      };
    },
  });
}
