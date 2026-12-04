Objective: E8 Progress (spec §11: "Per-exercise charts, adherence, block completion"; Stitch design "Mi Progreso y Mapa de Bloques"): the student sees her adherence, personal records, per-exercise load over the last 8 weeks and the map of her 12 blocks.
Branch: `feat/e8-progress` (from `main` 8ce4516). Delivery: ask-on-risk. Runner: vitest (`npm test`), Playwright (`npm run build` then `npx playwright test`).

## Specs

- S1 Adherence (user-approved): "Adherencia: del bloque actual de 28 días, no del mes calendario; sesiones completadas / días prescritos de su rutina en las semanas ya transcurridas del bloque." Completed sessions are counted once per (block, week, day_index), as `completedDays` does. Weeks already elapsed include the current week.
- S2 Personal records (user-approved): "Récord personal (PR): el mayor peso levantado en un ejercicio, con sus repeticiones; la tarjeta cuenta los ejercicios cuyo récord se logró en el bloque actual. Series sin peso (tiempo o peso corporal) no cuentan para récords ni gráfica." Records are per `exercises.id` (not per `day_exercises.id`). Ties: the earliest set holding the max weight is the record (more reps at the same weight wins over fewer).
- S3 Load chart (user-approved): "Gráfica: por ejercicio, el mayor peso de cada semana en las últimas 8 semanas, fechado por el inicio de la sesión (no por la hora de edición)." Weeks are 7-day buckets ending today (Mexico City date); a week without sets of that exercise has no point. The exercise list holds the exercises she logged with weight in those 8 weeks. Rendered as accessible inline SVG with an equivalent data table for screen readers (user choice "Sí, con gráfica en SVG (Recommended)"; no new dependency).
- S4 Block map (user-approved): "Mapa de bloques: completado = bloque ya pasado (con sus sesiones hechas, p. ej. 14/16); en curso = semana X de 4; bloqueado = comprado y aún no abre, con los días que faltan; sin comprar = con enlace a compra." Purchased = position in `[block_from ?? 1, block_to ?? 12]`; unlock date derived from the same drip formula as `currentPosition` (`startsOn + 28 × (position − first − unlockOffset)` days, never before `startsOn`).
- S5 Enrollment (user-approved): "Con varias inscripciones se usa la activa más reciente, igual que la pantalla Hoy." Without an active enrollment the screen says so and links to the purchase.
- S6 Screen: `/app/progreso`, reachable from the student home; layout after the Stitch design (header "Mi progreso" with "Guía Anual · Bloque N en curso", two tabs "Resumen y marcas" and "Mapa de bloques", KPI cards, exercise select + chart + PR card, block list). Light theme, WCAG 2.2 AA (44 px targets), es-MX. Reads only through the student client (RLS); no migrations.
- Assumptions (not asked): the Stitch bottom tab bar is not part of E8 (no Biblioteca screen yet); the home gets a "Mi progreso" link instead. Sets of open (unfinished) sessions count for records and the chart; adherence counts only completed sessions.

## Tasks

- T1 (S1-S5): read model. Pure domain in `src/features/progress/domain` (block map with unlock dates, adherence, records, weekly top weights) with table tests; `readProgress` use case with ports and fake-repository tests; Supabase repository (student client). Route: delegated (writer; trigger: long-session context backstop). Risk: none (reads under existing RLS). Status: pending.
- T2 (S6): screen `/app/progreso` (thin route, UI in `src/features/progress/ui`), home link, e2e with a backdated enrollment and logged sets. Route: delegated (writer; trigger: long-session context backstop). Risk: none. Status: pending.

Route evidence: T2 needs T1's read model (sequential); each is one unit with its tests; writers are delegated only because the parent session is past the long-session backstop.

## Log

- L1 (2026-12-04, user): "sigue con la pantalla de mi progreso de Stitch"; chose "Construir E8 completo (Recommended)" after being told the screen does not exist (epic E8).
- L2: map (explorer): `currentPosition` (`src/features/workout-session/domain/today.ts:24-37`) and SQL `enrollment_current_block`/`block_unlocked` define the drip; `program_outline` RPC gives purchased/unlocked per block; no notion of block completion exists; `workout_sessions` (block_position, week, day_index, started_at, completed_at) and `set_logs` (weight_kg, reps, logged_at reset on update) are readable by the student under RLS; `set_logs.day_exercise_id → day_exercises.exercise_id`; planned days per routine week = `workout_days` of her template where `week_from <= W <= week_to`, W = `block_templates.week_offset + week in block`; no chart library installed; spec §304 defines adherence as "sessions completed / prescribed".
- L3 (2026-12-04, user): approved the S1-S5 definitions with "Sí, con gráfica en SVG (Recommended)".
