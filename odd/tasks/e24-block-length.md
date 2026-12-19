# E24 Block length per program (8-week blocks)

Objective: a program sets how many weeks its blocks last (4 today, 8 for "Sistema de Fuerza Progresiva 2027": 6 blocks × 8 weeks, sold per block or whole); the student sees "Bloque 1 · Semana 5".
Branch: feat/e24-block-length. Delivery: ask-on-risk (forecast ~900 authored lines, over 400: ask the chain strategy when publishing). Runners: pgTAP (`supabase test db`), vitest, Playwright.

## Specs

- S1 Block length per program: `programs.weeks_per_block`, 4 (default, every current program) or 8. Every block of a program has that many weeks. Existing programs and data do not change.
- S2 Weeks run 1..weeks_per_block everywhere a week of a block is stored or checked (block weeks, workout sessions, check-ins, her position, week advances): the student advances week by week through the whole block and only after its last week to the next block she bought; the coach can set her position to any week of the block.
- S3 Routines map to blocks by the block's length: a block uses routine weeks `week_offset + 1 .. week_offset + weeks_per_block` (an 8-week routine covers one 8-week block); day unlocking and the routine-week triggers follow it.
- S4 Check-ins (user, L2): the weekly check-in every week; the "cierre del mes" (monthly scope) in weeks 4 and 8 of an 8-week block, i.e. every 4th week of the block (4-week blocks: week 4, as today).
- S5 Student screens show the real length: Today "Bloque N · Semana M" (M up to 8), progress "Semana n de 8", adherence over the whole block, next-week flow.
- S6 CMS: the program form sets the block length; block pages edit as many weeks as the block has; routine mapping, enrollment week selector and labels follow it; "meses por periodo" reads "bloques por periodo".
- S7 Sales: one period can be one block (`months_per_period = 1`), offers "1 bloque" and "Programa completo" (already supported; only wording).
- S8 Progression rules shaped on 4 weeks (weekly wave, technique first) repeat in 4-week cycles inside a longer block (weeks 5-8 behave as 1-4). Assumption, not asked.
- S9 The high-fatigue alert counts consecutive weeks with the program's block length.
- S10 Docs (technical spec data model and §6) and seeds accept the new length.

## Tasks

- [x] T1 S1-S4, S9 Database: column, week checks 1..8 with a trigger against the program's length, functions (`workout_day_unlocked`, routine triggers, `program_position`, `advance_week`, `set_program_position`, `check_in_is_current`, check-in month rule, fatigue alert), pgTAP. Route: delegated (context backstop). Risk: item 1 (migration replacing column checks and functions on stored data). Commits efba986, 6f5575d.
- [x] T2 S2-S8 App: `weeksPerBlock` in program data; replace the 4 hard-coded copies of `WEEKS_PER_BLOCK`; today/next position, progress and adherence, check-in scopes, progression cycles, CMS forms and labels, storefront wording; vitest. Route: delegated after T1 (depends on the column). Risk: item 3 (shared domain helpers). Commit 9012f55.
- [x] T3 S2, S4, S5, S10 e2e for an 8-week block (advance 4→5 in the block, monthly close at 4 and 8, 8→next block), seeds, docs. Route: inline after T2. Risk: none.

## Log

- L1 (2026-12-19): user, after the analysis of Laura's PDF "Sistema de Fuerza Progresiva 2027" (6 blocks of 8 weeks, 4 days/week, home and gym, sold per block or the 6 blocks): "Creo que te estas confundiendo con el punto 1, un bloque es de 8 semanas y Laura solo menciona que por ejemplo el Bloque 1 es Fuerza 1, el bloque 2 es fuerza 2, solo es cuestion de nombres que no vale la pena reflejarlo en la app lo trabajamos como bloques"; then, offered 8-week blocks in the app (configurable block length) vs 12 blocks of 4: "sí, vamos por bloques de 8 semanas en la app".
- L2 (2026-12-19): user, on when the monthly close falls in an 8-week block: "Semana 4 y 8".
- L3 (2026-12-19): explorer map (DB checks/functions, 5 copies of WEEKS_PER_BLOCK, CMS, progress, check-ins, progression, alert `(block_position - 1) * 4 + week`, tests, seeds). Spot check: `workout_day_unlocked` uses `bt.week_offset + 4` (20261130151616_content_and_enrollments.sql:312). Design: per-program column (default 4), weeks_per_block in (4, 8).
- L4 (2026-12-19): T1 by a bounded writer: pgTAP RED (column missing) then GREEN, suite 859 pass. Independent verifier: S1-S4, S9 met, no blockers; gap found (moving a block with week 7 to a 4-week program passed). Reproduced, RED test, guard `blocks_check_length` added (6f5575d), plus test that a program cannot grow past a mapped 4-week routine; suite 861 pass. Accepted notes: shrink race (coach only), constraint rescans at current scale.
- L5 (2026-12-19): T2 by a bounded writer (resumed after a usage-limit stop): 19 RED vitest across 8 files, then GREEN; parent added `weeksPerBlock` to two fixtures outside its surface; vitest 1384, tsc 0, eslint 0 errors (2 pre-existing warnings). Commit 9012f55.
- L6 (2026-12-19): T3 inline: e2e for an 8-week block (week 4 monthly close then week 5, "Semana 5 de 8"; week 8 monthly close then next block), CMS e2e copy updated ("bloques por periodo", "Las semanas del bloque…"), seed `weeksPerBlock` (RED then GREEN), technical spec and seed README. vitest 1385, full e2e 146 pass.
