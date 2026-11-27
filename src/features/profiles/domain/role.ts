// Roles from docs/technical-spec.md §4.2: students train, coach (Laura and staff) and admin (us)
// run the panel. Mirrors the `app_role` enum in supabase/migrations.
export const ROLES = ["student", "coach", "admin"] as const;

export type Role = (typeof ROLES)[number];

export function parseRole(value: unknown): Role | null {
  return ROLES.find((role) => role === value) ?? null;
}

// Staff may open the admin area. A missing profile is never staff.
export function isStaff(role: Role | null): boolean {
  return role === "coach" || role === "admin";
}
