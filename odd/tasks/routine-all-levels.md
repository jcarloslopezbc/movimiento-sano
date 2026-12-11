Objective: a routine can be marked for all levels, so one routine serves every student whatever level she picked in onboarding.
Branch: `feat/routine-all-levels` (from `main` 622b004). Delivery: ask-on-risk. Runner: vitest (unit) + Playwright e2e against local Supabase.

## Specs

- S1 "quiero que la rutina pueda marcarse para todos los niveles": `workout_templates.level` becomes nullable; null means all levels (same convention as `library_items.level`). The CMS routine form offers "Todos los niveles" next to Básico, Intermedio and Avanzado; the admin program page shows that label. The assistant's routine draft accepts no level (all levels).
- S2 Student selection (Hoy, check-ins, progress, coach dashboard): a routine for all levels matches every student level. Assumption: when a block has, for the same environment, a routine of the student's level and one for all levels, the routine of her level wins.

## Tasks

- [x] T1 S1-S2 migration, domain, CMS, assistant, selection with precedence, tests and docs — route: inline (one behavior; no writer reason). Risk: item 1 (persisted schema change). Commit: see L4.

## Log

- L1 (2026-12-10, user): "quiero que la rutina pueda marcarse para todos los niveles"
- L2 (2026-12-10): map (explorer): enum `training_level` is shared with `onboarding_answers.level` and `library_items.level`, so nullable beats a new enum value; no unique (program, environment, level) constraint; selection is `.eq(level)` plus first-per-environment dedupe in `supabase-workout-repository.ts` `routinesForBlock` (also check-ins) and `supabase-progress-repository.ts` `routines` (progress, dashboard).
- L3 (2026-12-10): T1 inline. Migration `20261210120000_routine_all_levels.sql` (drop not null + comment); `parseTemplateInput` reads an empty level as null; `pickRoutinePerEnvironment` (her level wins, else first) used by `routinesForBlock` and progress `routines`, both filtering `level.eq.X,level.is.null` on the embedded template; CMS select "Todos los niveles" (empty option; a new routine now defaults to all levels), admin list label; assistant `create_routine` no longer requires level. RED: unit (3 failed), e2e today and progress against the previous code (progress RED re-observed with only that repository reverted, after fixing a test navigation race). GREEN: vitest 1223, tsc, eslint, e2e today/progress/check-ins/cms/progression 23 passed; coach-panel.spec.ts:106 failed locally with `SocketError: other side closed` (known local flake, alerts inbox, does not use routine selection). Not done: assistant `edit_routine` cannot switch a routine back to all levels (the enum has no empty value; the CMS can).
- L4 (2026-12-10): T1 commit 9e11222. Independent verifier: S1 PASS, S2 PASS, no blockers (local PostgREST probes confirm the embedded `.or` drops non-matching rows). Native review (user granted), lenses risk + reliability over main..9e11222 (lineage review-8f95087e0c9a11b2): approved, acknowledged. Advisory follow-ups (non-blocking): validate the level before interpolating it into `.or()`; e2e for the CMS "Todos los niveles" default and label; assistant `edit_routine` cannot reset to all levels; e2e precedence on progress/check-ins. Next: push / PR when the user asks; then collapse the staging demo to 2 all-levels routines.
