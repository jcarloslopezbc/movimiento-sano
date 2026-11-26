// Answers no sooner than `ms`, whether the work succeeds or fails. Supabase answers
// faster for emails without an account; a fixed floor hides that difference.
export const AUTH_RESPONSE_MINIMUM_MS = 500;

export async function withMinimumDuration<T>(ms: number, work: Promise<T>): Promise<T> {
  const floor = new Promise<void>((resolve) => setTimeout(resolve, ms));
  const [outcome] = await Promise.allSettled([work, floor]);
  if (outcome.status === "rejected") throw outcome.reason;
  return outcome.value;
}
