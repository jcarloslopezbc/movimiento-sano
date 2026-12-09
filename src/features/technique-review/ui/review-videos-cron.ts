import "server-only";

import { cronSecretMatches } from "@/shared/infrastructure/cron-secret";

// Daily retention endpoint (odd/tasks/e15-technique-review.md S7), called by a Coolify scheduled
// task with `Authorization: Bearer $CRON_SECRET`. 500 when the secret is not configured (never
// open), 401 for a wrong one; 200 with the counts, or 500 with them when a video could not be
// deleted (it is retried on the next run).
export async function handleReviewVideoRetention(
  request: Request,
  deps: { cronSecret: string | undefined; run: () => Promise<{ deleted: number; failed: number }> },
): Promise<Response> {
  const secret = deps.cronSecret?.trim();
  if (!secret) {
    console.error("Review video retention is not configured: set CRON_SECRET");
    return new Response("Cron not configured", { status: 500 });
  }
  if (!cronSecretMatches(request.headers.get("authorization"), secret)) return new Response("Unauthorized", { status: 401 });
  try {
    const result = await deps.run();
    return Response.json(result, { status: result.failed > 0 ? 500 : 200 });
  } catch (error) {
    console.error("Review video retention failed", error);
    return new Response("Retention failed", { status: 500 });
  }
}
