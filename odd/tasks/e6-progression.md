Objective: E6 Progression engine (spec §6, docs/technical-spec.md:275-296): pure suggestion rules from the guide, shown on the Today screen; the engine never changes the prescription.
Branch: `feat/e6-progression` (from `main` c77de51). Delivery: ask-on-risk. Runner: vitest, pgTAP (`supabase test db`), Playwright (local Supabase env from `supabase status -o json`, `npm run build` then `npx playwright test`).

## Specs

User-approved package (L2, user: "esta bien asi"), proposal text verbatim (es-MX):
- S1 Engine: "Motor: funciones puras con las 7 reglas de §6. Cada sugerencia propone una sola acción: mantener, +reps, +carga, +serie o mejorar tempo, con el motivo en español citando la regla del bloque. Se calcula con las 2 últimas sesiones terminadas de ese ejercicio y la última fatiga semanal."
- S2 Fatigue gate: "Umbral de fatiga: una columna nueva por bloque, `fatigue_gate` (vacía = sin freno), editable por el coach en el admin. El seed quedaría en 8 para los bloques 4, 7 y 8, y en 9 para el 10. Así la clienta lo puede cambiar sin código."
- S3 Load rounding: "Redondeo de carga: +2 a 5 % redondeado a 1 kg por debajo de 20 kg y a 2.5 kg desde 20 kg."
- S4 UI: "Interfaz: una línea de sugerencia dentro de la tarjeta de cada ejercicio en la pantalla Hoy, con el estilo actual porque no hay diseño de Stitch. Las series siguen precargadas con lo último que hizo; la sugerencia nunca cambia la prescripción."
- S1b RPE ceiling (L6, user: "Dejalo asi"): the engine holds when the last session's average RPE is above the block's `rpe_max` (after the fatigue gate, before the block rule).
- S5 No history: "Sin historial para ese ejercicio: no se muestra sugerencia."
- §6 rule table (docs/technical-spec.md:281-291) is part of S1: single_variable, fatigue_gate, technique_first, weekly_wave, load_priority, volume_priority, deload; output `{ action: 'hold' | 'add_reps' | 'add_load' | 'add_set' | 'improve_tempo', amount?, reason }`. Assumption: the gate (S2) applies on top of the block's `progression_rule`; "fatigue > threshold" is strict (> as in §6).
- Standing UI rules: Tailwind + `@/shared/ui/primitives`, thin routes, components in `src/features/<feature>/ui/`, light theme, WCAG 2.2 AA (44 px targets), es-MX copy; code and tests in English.

## Tasks

- T1 (S1, S3, S5): pure engine in `src/features/progression/domain` with vitest per rule. Route: delegated (writer; parallel with T2, context backstop). Risk: none (pure module, 41 tests). Status: done (see L4).
- T2 (S2): migration `blocks.fatigue_gate` (smallint 1-10, null), seed values, CMS block form field, pgTAP. Route: delegated (writer; parallel with T1). Risk: item 1 (schema change on existing table, additive nullable). Status: done (see L3).
- T3 (S1 inputs, S4, S5): repository reads (last 2 completed sessions per exercise, latest weekly fatigue), `readToday` suggestion, Today card line, e2e. Route: delegated (writer; context backstop). Risk: none (read-only, additive). Status: done (see L5).

Route evidence: T1 and T2 have disjoint surfaces and each takes several minutes; the parent session is past the long-session backstop. T3 depends on both.

## Log

- L1 (2026-12-04, user): "empieza con E6".
- L2 (2026-12-04): explorer map: blocks already have rpe_min/max, rir_target, progression_rule (one per block, CMS select in `src/features/coach-admin/ui/program-forms.tsx:70-82`); no fatigue threshold column; seed blocks 7, 8, 10 are load_priority (only 4 is fatigue_gate); no progression code; reuse `SetGroup`/`parseSetsScheme` (`src/features/program/domain/day-exercise.ts`), `Block` (`program.ts:61-64`), `currentPosition` (`workout-session/domain/today.ts:25`), `LoggedExercise` (`workout.ts:16-21`); prefill port `latestSetValues` returns one latest set only; Today card in `workout-session/ui/today-view.tsx:269-275`. No Stitch design. User approved the package: "esta bien asi".
- L3 (2026-12-04): T2 done: migration 20261205090000 (no grant change; blocks has table grants + RLS), 9 pgTAP (RED observed), seed + loader test, CMS field "Freno por fatiga". vitest 730, pgTAP PASS, tsc and eslint clean. Staging is not seeded (e2-content L56), so staging blocks keep fatigue_gate null until the coach sets it or a seed runs there.
- L4 (2026-12-04): T1 done: `suggestProgression(input): Suggestion | null` in src/features/progression/domain (41 vitest, full 771). Interpretations: gate → RPE ceiling → rule; load +3.5% rounded (19 kg→+1, 20→+2.5, 120→+5); bodyweight/timed never add_load; weekly_wave W1 tempo, W2 +≤2 reps, W3 load, W4 hold; deload always hold (block 12 reason says one set less). Unrequested addition to confirm with the user: hold when last session's average RPE > block rpe_max. rirTarget unused.
- L5 (2026-12-04): T3 done: ports blockProgression, recentSessions (one query, completed only, 600-row cap), latestWeeklyFatigue; SuggestionLine in today-view. vitest 774, e2e/progression.spec.ts 2 tests. Seam check after db reset: build OK, Playwright 78 passed. Pending: user answer on the RPE-ceiling hold (L4).
- L6 (2026-12-04, user): "Dejalo asi" — keep the RPE-ceiling hold (S1b).
- L7 (2026-12-04, user): "Si" to publishing as a chain like E7 (feature-branch-chain). Linear history kept locally as `backup/e6-progression-linear` (same tree). Tracker `feat/e6-progression` (draft, empty opening commit); 01 `-01-fatigue-gate` (4e45872, ce76fbe → 144 lines); 02 `-02-engine` (6b3e36d → 434, `size:exception`: engine with its tests); 03 `-03-today` (2781bbe and the E6 records → 297).
