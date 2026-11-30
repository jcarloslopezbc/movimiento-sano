# E2: content model + CMS

Objective: E2 "Content model + CMS — Tables, RLS, admin CRUD, Bunny picker, seed scripts" (spec §11), plus a minimal `enrollments` table so the student read policies are final from the start.
Branch: `feat/e2-content-schema` (T1), later slices on their own branches · Delivery: `ask-on-risk`, one PR per slice (≈400 lines), push/PR on request · Test runner: pgTAP (`supabase test db`), Vitest (unit), Playwright (e2e) against local Supabase.

## Specs

- S1: Spec §4.1 content tables, verbatim columns: `programs` (`slug`, `title`, `kind` (`annual_guide`, `core_sano`, `mujer_fuerte`), `duration_weeks`, `is_published`), `blocks` (`program_id`, `position` (1–12), `title`, `quote`, `goal_md`, `guidelines_md`, `rpe_min`, `rpe_max`, `rir_target`, `progression_rule` (enum, see §6)), `weeks` (`block_id`, `position` (1–4), `focus_md`), `workout_templates` (`program_id`, `environment` (`gym`, `home`), `level` (`basic`, `intermediate`, `advanced`), `title`, `cover_weeks`), `workout_days` (`workout_template_id`, `week_from`, `week_to`, `day_index` (1–5), `title`, `video_id`), `exercises` (`name`, `demo_video_id`, `cues_md`, `muscle_groups text[]`, `equipment text[]`), `day_exercises` (`workout_day_id`, `position`, `exercise_id`, `superset_group`, `sets_scheme jsonb`, `rest_seconds`, `tempo`, `intensity_type` (`rpe`, `rir`, `pct_rm`), `intensity_value`, `goal_tag` (`strength`, `hypertrophy`), `requires_review bool`, `notes_md`), `block_templates` (`block_id`, `workout_template_id`, `week_offset`), `videos` (`provider` (`bunny`, `youtube`, `loom`), `provider_id`, `library_id`, `title`, `duration_seconds`), `library_items` (`video_id`, `category` (`hypopressive`, `mobility`, `core_girdle`, `therapeutic`), `level`, `body_zones text[]`, `conditions text[]`, `when_to_use_md`, `position`). §4: "all tables with `id uuid pk`, `created_at`, `updated_at`". Progression rule ids (§6): `single_variable`, `fatigue_gate`, `technique_first`, `weekly_wave`, `load_priority`, `volume_priority`, `deload`.
- S2: Minimal enrollments (L2, user: "sí, crea enrollments mínima en E2.1"). Spec §4.2: "`enrollments` | `user_id`, `program_id`, `status` (`active`, `paused`, `expired`, `refunded`), `starts_on`, `ends_on`, `source` (`stripe`, `manual`), `stripe_ref`"; §5.1: "enrollment stays `pending` until …" (so `pending` is a status too); §5.2: "Coach can override per enrollment (`unlock_offset`)". No payments, Stripe or webhooks (E3).
- S3: Spec §4.4: "Content tables: `select` for users with an active enrollment in the program; drip enforced by a `block_unlocked(user_id, block_id)` SQL function (see §5). Write access only for `coach` and `admin`." §5.2: "`current_block = floor(days_since(enrollment.starts_on) / 28) + 1`, capped at 12. Block N is readable when `N <= current_block`. … Computed in SQL so RLS and UI agree." Confirmed by the user (L4): "active" = status `active` and today in `America/Mexico_City` (L7; was the student's time zone) within `starts_on`..`ends_on`; only published programs are readable by students; workout days and their exercises are readable when an unlocked block maps (`block_templates`) to their weeks; `exercises`, `videos` and `library_items` are shared, readable with any active enrollment. Students read their own enrollments; staff read and write all.
- S4: Spec §4.4: "RLS tests are mandatory in CI (pgTAP or Supabase test helpers)."
- S5: Spec §7: "Content CMS: CRUD for programs, blocks, weeks, templates, days, exercises, library items. Drag-and-drop ordering. Markdown editor for copy. Bunny video picker (list library via Bunny API, server-side key)."
- S6: Spec §11 E2 "seed scripts"; §1.3 lists 5 content questions "blocking for seed data": only unambiguous content is seeded until the client answers.

## Tasks

| ID | Specs | Route | Status | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1 S2 S3 S4 | inline | done (L3-L8) | afa9670, d641446, 98cf127 |
| T2 | S1 S3 | inline | pending | |
| T3 | S5 | inline | pending | |
| T4 | S5 | inline | pending | |
| T5 | S6 | inline | pending | |
| T6 | S1-S6 | inline | pending | |

- T1 (E2.1): migration with the content tables, enums, `enrollments`, `updated_at` trigger, `block_unlocked()`, grants and RLS; pgTAP tests. Risk: items 1-2.
- T2 (E2.2): feature `content` (domain, ports, Supabase adapters, use cases), unit tests.
- T3 (E2.3): `/admin` CMS CRUD, markdown editor, drag-and-drop ordering; e2e. Risk: item 2.
- T4 (E2.4): Bunny picker (server-side list, register in `videos`); needs Bunny secrets from the user. Constraint (L5, A2): `videos` is readable with any active enrollment, so the §5.5 signer must authorize through the day/exercise/library row the student can read, never through `videos` alone. Risk: items 2, 5.
- T5 (E2.5): seed scripts for unambiguous content.
- T6: docs (spec §4.4 notes, feature README).

Route evidence: sequential slices sharing the schema; no parallel units, no writer trigger → inline. Forecast ≈2000+ authored lines → chained PRs.

## Log

- L1 (2026-11-30, user): "sí, revisa la §11 y propón el plan" → plan E2.1-E2.5 proposed (schema, feature `content`, CMS, Bunny picker, seeds).
- L2 (2026-11-30, user): "sí, crea enrollments mínima en E2.1".
- L3: T1 written on `feat/e2-content-schema` (afa9670). Migration `20261130151616_content_and_enrollments.sql`: 10 content tables + `enrollments` (status incl. `pending`, `unlock_offset` -11..11), enums, `updated_at` trigger, deferred unique positions (CMS swaps), `enrollment_current_block()`, `user_today()` (profile time zone), `active_enrollments()`, `has_active_enrollment()`, `block_unlocked()` (students only about themselves), `workout_day_unlocked()`, staff-manage + student-read policies, no anon. RED: `content.test.sql` planned 59, ran 0 (tables missing). GREEN after `supabase db reset`: pgTAP 108/108 (59 + 49), lock check ok. Spec §4.4 bullet added. Risk: items 1 (new persisted schema) and 2 (RLS, definer functions) → independent verifier launched.
- L4 (2026-11-30, user): "sí, confirmo los supuestos" → S3 assumptions confirmed (today in the profile time zone, published programs only, shared exercises/videos/library, days via unlocked blocks).
- L5: Independent verifier over a8e4586..afa9670: S1-S4 met, no blockers (probes as student/coach/anon in rolled-back transactions; 108/108, lock ok). Advisories: A1 a student can shift the drip by < 1 day through their own `profiles.timezone` (e.g. Pacific/Kiritimati shows block 2 ~20 h early; UTC-11 keeps access ~5 h after `ends_on`) → product decision for the user; A2 videos of locked days are readable (follows confirmed S3) → recorded as a T4 constraint; A3 `enrollment_current_block` returned 1 the day before `starts_on` → fixed (0 before start). Added tests: override capped at 12, start tomorrow / next year → 0, paused and pending enrollments show no blocks. RED: test 25 FAIL (start tomorrow gave 1); GREEN after reset 113/113 (64 + 49), lock ok. Informational: upsert by position cannot use the deferred unique constraints; no uniqueness on (template, weeks, day_index). Verifier scratch /tmp/tmp.Kwc4TCjEz6 removed.
- L6: Native review of a8e4586..HEAD (lenses risk/reliability; `.atl/` excluded as untracked) approved and acknowledged (lineage review-3485e5ed43f132c5). First capture attempt failed before reviewing (zsh has no `mapfile`); the same slots were reoffered and relaunched with bash. Non-blocking advisories (text not exposed by the capture, only locations): R1-001 and R3-002 at `user_today` (migration 232-233, the time zone drip shift, A1), R3-001 at `block_templates` (140-148), R3-003 suggestion at the test enrollment fixtures (52-57). Open for the user: A1 decision.
- L7 (2026-11-30, user, on A1: "sí, usa la hora fija de México"): `user_today(target)` replaced by `access_today()` (always America/Mexico_City); the profile time zone no longer moves unlocks or the end of access. RED: `access_today()` missing. GREEN after reset 115/115 (66 + 49), lock ok. Spec §4.4 bullet updated.
- L8: 98cf127 assessed medium, `review_due` false (`under_budget`, 32 lines) → no native review; stays pending until a high-risk commit or the user asks. No new independent verifier: this is the correction for verifier advisory A1, pinned by the two new pgTAP tests. T1 ready for push/PR.
- L9 (2026-11-30, user: "sí, haz el push y abre el PR"): pushed `feat/e2-content-schema`, opened PR #14 (single PR, ~640 lines, migration + its tests). Next: CI on the PR, merge on request, then the first `migrate-staging` run applies the migration.
- L10 (2026-11-30, user: "sí, haz el merge"): PR #14 merged (3d52873) after CI green. Publish image run 46453705725 applied `20261130151616_content_and_enrollments.sql` on staging, deploy ok; CI on main run 46453705861 checked. Next: T2 (feature `content`).
