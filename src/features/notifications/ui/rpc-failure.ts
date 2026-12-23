// Supabase answers failures in `{ error }`, not as rejected promises (push-notifications T11,
// T3 R3-003/R3-006): a call that ignores the field silently swallows the failure. The mark-read
// actions and the sign-out cleanup must never throw into the UI or block the sign-out, so the
// failure is only logged with the context that says which write it was.
export function reportRpcFailure(context: string, error: unknown): void {
  console.error(context, error);
}
