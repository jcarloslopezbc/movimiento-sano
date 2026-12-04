# E2 routine standard

Objective: a standard routine format able to express any routine like `Rutina gym (4).pdf` (the base), loaded through the CMS.
Branch: `feat/e2-routine-standard`. Delivery: ask-on-risk. Tests: vitest, pgTAP (`supabase test db`), Playwright e2e.

## Specs

- S1: Set groups express, besides "N reps × sets": rep ranges ("10 a 15 reps x4"), max reps ("MÁXIMAS"), timed sets ("20/30/40 segundos"), duration ("Escaladora 20 minutos"), each with an optional load hint. Existing stored `{reps, count, load_hint}` rows keep reading the same (no stored data rewritten).
- S2: Intensity and rest accept a range: "RPE 9/10", rest "2 a 5 minutos". Single values keep working.
- S3: An exercise may name an optional alternative exercise ("Press militar con barra o en máquina").
- S4: A routine holds an optional progression text (PDF p4: weekly progression).
- S5: The block's RPE range is the month's reference; a day exercise's RPE is the prescription. When an RPE prescription falls outside the RPE range of a block that uses the routine, the CMS shows a warning and still saves.
- S6: Standard content is neutral: no personal data from the base PDF ("Lau", her log template, her pilates class). Superset rests use the existing per-row rest (rest after that exercise). Optional cardio stays as a row with notes.
- S7: The base PDF is loaded as the first routine (gym) by the seed; its level and bimester wait for the client (assumption until confirmed: not assigned to blocks).

## Tasks

| ID | Specs | Route | Status | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1 S2 S3 S4 | inline | done (L3) | see L3 |
| T2 | S1 S2 S3 S4 S5 | inline | done (L3) | see L3 |
| T3 | S6 S7 | inline | pending | |

- T1: migration (additive: `day_exercises.intensity_value_max`, `rest_seconds_max`, `alternative_exercise_id`; `workout_templates.progression_md`) + pgTAP; domain set-group union and notation, ranges, alternative; adapter read/write. Risk: item 1 (stored `sets_scheme` format read by the new reader), item 3 (CMS notation).
- T2: CMS forms (sets notation help, ranges, alternative, progression text) + RPE warning + e2e.
- T3: seed of the base gym routine (catalog exercises, 16 days, prescriptions) + docs (spec §1.2/§4.1).

Forecast: ~700 authored changed lines (above 400: ask-on-risk applies on publish).
Route evidence: units depend on each other (domain → adapter → UI → seed), no parallel writer reason; inline.

## Log

- L1 (2026-12-03, user): "Mas bien, recuera que este pdf es base, y estamos creando un nuevo modelo estandar dime tu como podria funcionar todo esto ya con lo que tenemos de contexto" → proposal accepted: "sí, arranca la feature".
- L2: Base PDF mapped (scratch extraction `gym.txt`, not committed): one 8-week gym routine, 4 days/week, week pairs 1-2..7-8 (16 day sheets, p20 titled "SEMANA 5 Y 6" in the weeks 7-8 slot, an erratum), 25 exercises, p4 weekly RPE 7-8 / 7.5-8 / 8-9 / 9-10, no video links. Model already holds program → block → `block_templates` (offsets 0/4) → routine (environment, level) → days (`week_from`/`week_to`) → `day_exercises`. Student UI does not read day exercises yet (only the CMS).
- L3: T1+T2 written inline, one commit (T1 alone would let a routine save without `progressionMd` wipe it). Migration `20261203120000_content_routine_standard.sql` (additive: `day_exercises.intensity_value_max`, `rest_seconds_max`, `alternative_exercise_id` on delete set null, range and not-itself checks; `workout_templates.progression_md`). Domain `SetGroup = { count, unit: reps|seconds|minutes, amount: number|"max", amountMax?, loadHint? }`; notation `10-15×4`, `máx×3`/`MÁXIMAS`, `30s×3`/`30seg`, `20min`, `@hint`; intensity and rest ranges; alternative; `blocksOutsideRpe` (S5). Adapter reads legacy `{reps, count, load_hint?}` the same and writes `{<unit>: amount, <unit>_max?, count, load_hint?}`; two FKs to `exercises` made the unhinted embed ambiguous (PGRST201, checked on local PostgREST): the select names both constraints; no other embed between the two tables. CMS: alternative select, rest and intensity max fields, notation hint and messages, summary with ranges and "o <alternativa>", RPE warning note per row (blocks using the day's weeks), routine "Progresión" field (also sent by the routine save action). RED: pgTAP planned 13, failed (columns missing); vitest domain 9 then 2 (blocksOutsideRpe), routine/adapter 7. The new e2e was written after the UI (RED not observed); the first run used a stale standalone build (old embed → PGRST201), green after `pnpm build`. GREEN: lint, typecheck, vitest 405, pgTAP 218, build, e2e 53. Docs: spec §4.1 and §4.4 notes, program README. Risk: item 1 (stored `sets_scheme` read by a new reader, new columns) → independent verifier.
