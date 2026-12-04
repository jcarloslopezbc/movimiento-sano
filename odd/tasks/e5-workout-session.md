Objective: E5 Workout session (spec §11: "Today screen, set logging, rest timer, tempo cue, offline queue"; flows §5.3-§5.5): a student opens today's workout of her routine (her onboarding environment and level), follows the day video or the exercise demos, and logs her sets, also without network.
Branch: `feat/e5-workout-session` (from `main` 6709a59). Delivery: ask-on-risk. Runner: vitest (`pnpm test`), pgTAP (`supabase test db`), Playwright (`pnpm test:e2e`).

## Specs

- S1 Routine choice (user): "Un programa que se va a vender tiene su version para gym y para casa, lo que cambia serian los ejercicios quiza porque en gym se usan maquinas y tambien podemos agregar video de como se usa y en casa es un video con la rutina por dia que la alumna puede serguir, es decir le pone play y hace el ejerciocio confomre va apareciendo en el video, claro esta que debe haber un registro por parte de la clienta con los ejercicios que se ven en el video y que fueron previamente configurados por la coach". Levels: "las 6 combinaciones, cada nivel cambia la rutina". Her routine is the one of her onboarding `environment` and `level` mapped to her current block.
- S2 Today screen (spec §5.3): current block and week from her active enrollment (drip counted from her first block bought, `unlock_offset` included); routine week = the block's `week_offset` + week in block; next day = first `day_index` of that week without a completed session. Shows the day video when the day has one (home: always), then the exercises in order with sets, rest, tempo, intensity, notes, alternative and a demo video per exercise. She can open the other days of the week.
- S3 Set logging (spec §4.3, §5.3): per set weight (kg), reps or seconds as the scheme says, optional RPE; prefilled with her latest log of the same exercise; finishing the session marks the day completed.
- S4 Rest timer (from the exercise's rest) and tempo cue (from its tempo, e.g. `3-1-2-0`, `TUT2`).
- S5 Offline (spec §5.4, §8 "Full workout logging without network; sync within 30 s of reconnect"): sets are stored on the phone first with a client id and synced when the network returns; retries never duplicate.
- S6 Signed video embeds (spec §5.5): Bunny embeds signed on the server after the RLS-checked read; the signing key never reaches the browser.
- Assumptions (not asked): with no routine for her environment and level in the current block she sees "Tu rutina se está preparando" (no other routine is substituted); without an active enrollment or onboarding the screen sends her to the purchase or onboarding as today; offline data lives in IndexedDB on the page (not the service worker cache, which keeps `/app` network-only for shared phones) and is wiped on sign-out; embeds are unsigned while no signing key is configured (Bunny token authentication off).

## Tasks

- T1 (S1, S2, S6): Today screen read-only: pure resolver (block, week, day), student content read, Bunny embed signer, `/app` home becomes "Hoy", other days of the week, missing-routine state. Route: inline. Risk: item 2 (server-side signing with the Bunny token key). Status: done (RED: resolver and use case tests failed on missing modules; signer and player tests written with their code, no separate RED; GREEN: vitest 50 files 541, e2e 60, pgTAP pass, typecheck and lint clean, build ok).
- T2 (S3): `workout_sessions` and `set_logs` (RLS, `client_id` unique) + logging UI with prefill and finishing the session. Route: inline. Risk: item 2. Status: pending.
- T3 (S4): rest timer and tempo cue. Route: inline. Status: pending.
- T4 (S5): offline queue (IndexedDB, idempotent upsert on `client_id`, sync on `online` and focus, wipe on sign-out). Route: inline. Risk: item 4. Status: pending.

Route evidence: sequential chain (T2 needs T1's screen, T3 and T4 need T2's logging); no parallel units, no writer trigger.

## Log

- L1 (2026-12-04, user): "arranquemos E5"
- L2 (2026-12-04, user): asked why home routines do not exist: they are content never provided (§1.3); the CMS already offers "Casa". Staging has zero `workout_templates`.
- L3 (2026-12-04, user): gym vs home model (S1 quote) and "las 6 combinaciones, cada nivel cambia la rutina".
- L4: map (explorer): schema fits (workout_days.video_id = day video; exercises.demo_video_id; block_templates.week_offset; sets_scheme groups `{reps|seconds|minutes, count, ..._max?, load_hint?}` parsed in `src/features/program/infrastructure/supabase-content-repository.ts:366-420`); pure domain in `src/features/program/domain/day-exercise.ts`, `routine.ts`; `enrollment_current_block` ignores `block_from` while `block_unlocked` counts from it; no Today resolver, no logs tables, no embed signer (env key needed), no Dexie; `src/app/sw.ts` keeps `/app` network-only; seed has 1 gym routine (intermediate) not mapped to blocks, no day videos.
- L5: T1 notes: Bunny embed host per current docs is `player.mediadelivery.net/embed/{library}/{guid}` (token = SHA256 hex of key + guid + expires seconds). `/app` home is now "Hoy" (keeps "Entraste como …" and the account links; `e2e/auth.spec.ts` and `e2e/onboarding.spec.ts` expect the new headings). `program` infrastructure now exports `DAY_EXERCISE_COLUMNS` and `DayExerciseRow` (no behavior change). Found and fixed an E4 bug while running e2e: the onboarding form's automatic React reset could land after the streamed page and wipe an answer she had just fixed (3 of 5 repeated runs failed); the form now submits through `startTransition` (24 of 24 repeated runs pass); it needs JavaScript now. The e2e fixture inserts day exercises one statement each (the `day_exercises_place_last` trigger numbers them on insert).
