# E1 step 3: roles

Objective: close E1 Foundation ("Repo, CI, Supabase project, auth, roles, design system, PWA shell", spec §11) with the `profiles` table, its roles, RLS and the CI step that applies migrations to staging.
Branch: `feat/e1-roles` · Delivery: `ask-on-risk`, local work-unit commits, push/PR on request · Test runner: pgTAP (`supabase test db`), Vitest (unit), Playwright (e2e) against local Supabase.

## Specs

- S1: Spec §4.2: "`profiles` | `user_id` (auth.users), `role` (`student`, `coach`, `admin`), `display_name`, `timezone`". Every auth user gets a profile (role `student` by default; accounts are created by an admin or on purchase, sign-up is off). Assumption: `timezone` defaults to `America/Mexico_City`.
- S2: Role source (L2, user: "Tabla profiles"): RLS and the app read the role from `profiles` through a `security definer` SQL helper; a role change applies immediately. Students can read their own profile and change only `display_name` and `timezone`, never `role`; `coach`/`admin` read all profiles (spec §4.4 "coach `select` all"); only `admin` changes roles (spec §7: "Roles: `admin` (us), `coach` (Laura and staff)").
- S3: Spec §4.4: "RLS tests are mandatory in CI (pgTAP or Supabase test helpers)."
- S4: App: the server reads the signed-in user's role; staff-only routes (`/admin`, placeholder for the E2 CMS) send students back to `/app` and anonymous users to `/login`.
- S5: Spec §3.x deployment: "Migrations live in `supabase/migrations`, are applied by CI to staging on merge to `main` … Never edit schemas from Studio in staging or production." (Pending item: "apply migrations to staging".)

## Tasks

| ID | Specs | Route | Status | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1 S2 S3 | inline | done (L3-L4) | 83ed08e, 5f3254b |
| T2 | S2 S4 | inline | done (L5) | see L5 |
| T3 | S5 | inline | waiting on user (L7) | see L7 |
| T4 | S1-S5 | inline | done (L8) | see L8 |

- T1: First migration: `app_role` enum, `profiles`, trigger on `auth.users` insert, `has_role()` helper, RLS + column grants; pgTAP tests; CI runs `supabase test db`. Risk: items 1-2 (schema, permissions).
- T2: Feature `profiles` or extension of `auth` (domain role, gateway reading the own profile), `/admin` placeholder gated by role, unit + e2e. Risk: item 2.
- T3: `publish.yml` applies migrations to staging (`supabase db push`) before deploy; needs repository secrets from the user (access token, staging DB password). Risk: items 1 and 5.
- T4: Docs: spec §4.2/§4.4/§11 notes, README of the feature, `.env.example` if needed.

Route evidence: sequential tasks sharing the schema; no parallel units, no writer trigger → inline. Forecast ≈500 authored lines.

## Log

- L1 (2026-11-26, user): "sí, empecemos con los roles"
- L2 (2026-11-26, user, on where the role is read): "Tabla profiles (Recommended)" — RLS and app read `profiles` via a security definer helper; immediate role changes; no JWT hook.
- L3: T1 done. Migration `profiles_and_roles`: `app_role` enum, `profiles` (FK auth.users on delete cascade, display name ≤ 80, IANA time zone checked by trigger, default America/Mexico_City), `handle_new_user` trigger (display name from sign-up metadata), backfill of existing users, `has_role()` and admin-only `set_role()` (security definer, empty search_path), RLS + column grants (no anon access; students read own row and update only display_name/timezone; coach/admin read all). RED: `supabase test db` planned 20, ran 0 (no table). GREEN: pgTAP 20/20, unit 128/128, e2e 39/39 (users created through the admin API get a profile), typecheck, lint; local check: 465 auth users, 465 profiles. CI runs `supabase test db` after `supabase start`. Risk: items 1-2 (schema, permissions).
- L4: Review of 83ed08e (lenses risk/reliability, lineage review-05d781c0a9a833b0) approved and acknowledged. Fixed R3-display-name-length-blocks-user-creation (WARNING: a sign-up display name over 80 characters would make the profile insert fail inside the auth.users trigger and block creating the user): `handle_new_user` truncates to 80. Added tests from R3 suggestions: 80/81-character boundary, `set_role` on an unknown user (P0002). Left: R3-timezone-trigger-cost (pg_timezone_names read per insert/timezone update; negligible at this volume). RED not observed for the truncation (fixed before running; the reviewer's scenario is now a test). GREEN: pgTAP 24/24 after `supabase db reset` (migration unpublished, edited in place).
- L5: T2 done. Feature `profiles` (domain `Role`/`parseRole`/`isStaff`, `readOwnRole`, `requireStaff()`), `/admin` placeholder "Panel de coach", `guardRoute` protects `/admin` too (session only; Next 16 auth guide: no database checks in the proxy, check near the data). The role check runs inside `Suspense` (cacheComponents refuses runtime data outside it): a top-level await failed the build, and content outside the boundary would reach students. RED: unit (2 guard cases, role module missing), e2e 3/3 failing (anon, student and coach all reached /admin). GREEN: unit 143/143, e2e 42/42 (student → /app and the response has no panel text; coach sees the panel and loses it right after the role changes back, without signing in again), typecheck, lint. Docs: features/profiles README, auth README. Risk: item 2 (authorization).
- L6: Review of 83ed08e..b17d524 (lenses risk/reliability) approved and acknowledged. R3-migration-edited-in-place (WARNING) does not apply: the migration has never left this machine (branch not pushed, no CI run, no remote) and the local database was reset; once pushed, fixes go in new migrations. Applied: R3-truncation-trailing-whitespace (`btrim(left(btrim(name), 80))`; RED on the old trigger: pgTAP FAIL, GREEN after reset 25/25) and R3-require-staff-failure-paths-unproved (unit: coach/admin pass, student and missing profile → /app, invalid claims → /login, profile read error throws; these pin existing behavior). GREEN: unit 149/149, e2e 42/42, typecheck, lint.
- L7: T3 written. `publish.yml` job `migrate-staging` (after `publish`, before `deploy-staging`, which now needs both): Supabase CLI 2.120.0, `supabase db push --db-url "$STAGING_DB_URL"`, fails fast when the secret is missing. Checked: YAML (yq: jobs and needs), `db push --db-url … --dry-run` against the local database (up to date). Pending, user: repository secret `STAGING_DB_URL` (session pooler string from the dashboard), then the first run on merge proves it. Staging has no migration history yet: the first push creates `profiles` and backfills existing accounts as students; the first admin is promoted once with SQL as postgres (`set_role` needs an admin). Risk: items 1 and 5.
- L8: T4 done. Spec §3 deployment step 2 (migrate-staging, `STAGING_DB_URL`, pending note removed) and §4.4 (roles, first-admin bootstrap, `/admin` check). Feature READMEs written with T2. Structural readback only (passive docs).
- L9: Review of b17d524..60eec51 (lenses risk/resilience/reliability) approved and acknowledged. Applied: R1-staging-db-secret-job-scope (secret only in the two steps that use it; `supabase/setup-cli` pinned to the v3.2.0 commit 689adcf), R3-migrate-staging-unproved-until-merge (dry-run step lists pending migrations first; push uses `--yes`), R4-002 (one retry after 15 s; simulated double failure: two calls, warning, exit 1), R3-require-staff-null-claims-without-error (unit). Not applied: R4-001 (the workflow-level `concurrency: publish-${{ github.ref }}` without cancel-in-progress already queues merges), R3-migration-edited-in-place-with-push-pipeline (same as L6: the migration never left this machine). GREEN: unit 150/150, YAML steps listed with yq, `db push --yes` against local (up to date), push-step bash syntax.
