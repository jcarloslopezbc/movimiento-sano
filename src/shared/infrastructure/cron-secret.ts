import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

// Whether a scheduled-task request carries `Authorization: Bearer <secret>`. Constant-time: compares
// fixed-length digests so the length of the secret does not leak either.
export function cronSecretMatches(header: string | null, secret: string): boolean {
  const expected = createHash("sha256").update(`Bearer ${secret}`).digest();
  const given = createHash("sha256").update(header ?? "").digest();
  return timingSafeEqual(expected, given);
}
