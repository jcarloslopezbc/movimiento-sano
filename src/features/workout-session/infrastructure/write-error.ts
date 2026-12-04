import { RefusedWriteError } from "../application/ports";

// Postgres SQLSTATE classes that no retry fixes: integrity constraints (23xxx: unique, foreign key,
// check, not null) and insufficient privilege (42501: RLS refused the row).
function refusedForGood(code: string | undefined): boolean {
  return typeof code === "string" && (code.startsWith("23") || code === "42501");
}

export function writeError(what: string, error: { message: string; code?: string }): Error {
  return refusedForGood(error.code)
    ? new RefusedWriteError(what, { cause: error })
    : new Error(`Could not write ${what}: ${error.message}`, { cause: error });
}
