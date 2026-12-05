import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

import type { AlertDigestMailer, AlertDigestRepository } from "../application/ports";

// `resolve` builds the collaborators only after the request is authenticated; it throws when the
// mail or database environment is missing (answered as 500).
type Deps = { resolve: () => { repository: AlertDigestRepository; mailer: AlertDigestMailer }; cronSecret: string | undefined };

// Constant-time: compares fixed-length digests so the length of the secret does not leak either.
function secretMatches(header: string | null, secret: string): boolean {
  const expected = createHash("sha256").update(`Bearer ${secret}`).digest();
  const given = createHash("sha256").update(header ?? "").digest();
  return timingSafeEqual(expected, given);
}

// Daily digest endpoint (S6), called by a Coolify scheduled task with `Authorization: Bearer
// $CRON_SECRET`. 500 when the secret is not configured (never open), 401 for a wrong one, 200 with
// the counts otherwise (also when nothing is new, with no email). A failed send gives the window
// back and answers 500 so the next run retries it.
export async function handleAlertsDigest(request: Request, { resolve, cronSecret }: Deps): Promise<Response> {
  const secret = cronSecret?.trim();
  if (!secret) {
    console.error("Alerts digest is not configured: set CRON_SECRET");
    return new Response("Cron not configured", { status: 500 });
  }
  if (!secretMatches(request.headers.get("authorization"), secret)) return new Response("Unauthorized", { status: 401 });

  try {
    const { repository, mailer } = resolve();
    const claim = await repository.claim();
    const alerts = claim.alerts.length;
    if (alerts === 0 || claim.claimed === null) return Response.json({ alerts: 0, recipients: 0, sent: false });
    const window = { previous: claim.previous, claimed: claim.claimed };

    if (claim.recipients.length === 0) {
      await repository.release(window);
      return Response.json({ alerts, recipients: 0, sent: false });
    }
    try {
      await mailer.send({ to: claim.recipients, alerts: claim.alerts, digestKey: claim.claimed });
    } catch (error) {
      await repository.release(window);
      throw error;
    }
    return Response.json({ alerts, recipients: claim.recipients.length, sent: true });
  } catch (error) {
    console.error("Alerts digest failed", error);
    return new Response("Digest failed", { status: 500 });
  }
}
