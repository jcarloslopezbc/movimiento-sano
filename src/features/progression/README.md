# progression

Progression suggestions for the Today screen (`odd/tasks/e6-progression.md` S1, S3, S5; spec §6). The engine only suggests; it never changes the prescription.

- `domain/progression.ts`: `suggestProgression(input)` returns `null` without history, otherwise one `{ action, amount?, unit?, reason }` (`hold`, `add_reps`, `add_load`, `add_set`, `improve_tempo`; `reason` in es-MX citing the block). Order: fatigue gate (strict `>`, null gate = none), RPE ceiling, then the block's rule (`single_variable`, `fatigue_gate`, `technique_first`, `weekly_wave`, `load_priority`, `volume_priority`, `deload`).
- `domain/load-step.ts`: load increase of about 3.5 %, rounded to 1 kg below 20 kg and to 2.5 kg from 20 kg, at least one step.
- Bodyweight and timed sets never get `add_load`; they progress by reps (seconds for timed work) or by a set at the top of the range.

Tests: `domain/*.test.ts` (vitest).
