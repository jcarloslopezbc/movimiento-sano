# profiles

User profiles and roles: `student`, `coach` (Laura and staff) and `admin` (us).

- `domain/`: `Role`, `parseRole`, `isStaff`. Mirrors the `app_role` enum.
- `infrastructure/`: `readOwnRole` reads the signed-in user's row from `profiles` (RLS allows only their own).
- `ui/`: `requireStaff()` for admin pages: coach/admin pass; students go to `/app`; no session goes to `/login`.

The role is read from the database on every request, so a change applies without signing in again. Database side (`supabase/migrations/*_profiles_and_roles.sql`): a profile is created for every auth user (student by default), `has_role()` for RLS policies, and `set_role()` (admin only) to change a role. Tests: `supabase/tests/profiles.test.sql` (pgTAP, `supabase test db`).

Routes: `src/app/admin` (placeholder for the E2 coach panel). The proxy only requires a session for `/admin`; the role check runs in the page, inside `Suspense`, so a student never receives the panel. See `docs/technical-spec.md` §4.2 and §4.4.
