import "server-only";

import { cronSecretMatches } from "@/shared/infrastructure/cron-secret";

import { runNotificationSweep, type SweepSummary } from "../application/sweep";
import type { CronSource, PushDispatcher, StaffNoticeSender, StudentNoticeSender } from "../application/ports";

// `resolve` builds the collaborators only after the request is authenticated; it throws when the
// database environment is missing (answered as 500).
type Deps = {
  resolve: () => {
    source: CronSource;
    sender: StaffNoticeSender;
    studentSender: StudentNoticeSender;
    dispatcher: PushDispatcher;
  };
  cronSecret: string | undefined;
};

// Every-minute endpoint (T5: S2, S5), called by a Coolify scheduled task with `Authorization:
// Bearer $CRON_SECRET`. 500 when the secret is not configured (never open), 401 for a wrong one.
// Otherwise 200 with the summary: the sections fail independently and are reported in `errors`
// with the status still 200, because the next minute retries them and a transient failure should
// not page anyone; 500 is only for a run that could not start at all.
export async function handleNotificationsCron(request: Request, { resolve, cronSecret }: Deps): Promise<Response> {
  const secret = cronSecret?.trim();
  if (!secret) {
    console.error("Notifications cron is not configured: set CRON_SECRET");
    return new Response("Cron not configured", { status: 500 });
  }
  if (!cronSecretMatches(request.headers.get("authorization"), secret)) return new Response("Unauthorized", { status: 401 });

  try {
    const collaborators = resolve();
    const summary: SweepSummary = await runNotificationSweep(collaborators);
    return Response.json(summary);
  } catch (error) {
    console.error("Notifications cron failed", error);
    return new Response("Notifications cron failed", { status: 500 });
  }
}
