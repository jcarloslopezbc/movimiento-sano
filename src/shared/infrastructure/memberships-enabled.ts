// The one switch for everything membership-related (plans, "Mis programas", auto-renew, staff panel).
// Server-only and read per request (like the Turnstile keys), so one image serves any deployment.
// Only the exact value "true" turns it on; unset or anything else hides memberships: nothing is
// deleted, the code and the data stay.
export function membershipsEnabled(source: Record<string, string | undefined> = process.env): boolean {
  return source.MEMBERSHIPS_ENABLED?.trim().toLowerCase() === "true";
}

// What a student sees when she reaches a membership action while memberships are hidden.
export const MEMBERSHIPS_UNAVAILABLE = "Las membresías no están disponibles por ahora.";
