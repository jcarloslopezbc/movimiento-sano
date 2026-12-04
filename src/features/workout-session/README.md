# Workout session

The student's Today screen and, in later tasks, set logging, the rest timer, the tempo cue and the offline queue (`odd/tasks/e5-workout-session.md`, spec §5.2-§5.5).

- `domain/today.ts`: `currentPosition` (block and week from the enrollment, mirroring the database drip: 28-day blocks from her first block bought, `unlock_offset`, capped at her last block and block 12), `routineWeek`, `nextDayIndex`, `accessToday` (date in Mexico City).
- `domain/workout.ts`: the screen's types (`Today` states: `no_enrollment`, `not_started`, `no_onboarding`, `no_routine`, `ready`). `domain/present.ts`: rest and intensity text.
- `application/read-today.ts` over the `WorkoutRepository` port: her active enrollment, her onboarding environment and level, the block, the routine of her environment and level mapped to that block, the routine week's days and the chosen day's exercises.
- `infrastructure/supabase-workout-repository.ts`: student client; RLS returns only what she has unlocked. Reuses `toDayExercises` from `program`.
- `infrastructure/bunny-embed.ts` and `video-player.ts`: player URLs built on the server after the RLS-checked read. Bunny embeds are signed (SHA256 hex of the token key + video id + expiry, 4 h) when `BUNNY_STREAM_EMBED_TOKEN_KEY` is set; set it in the environment before enabling token authentication on the Bunny library, or the videos stop playing. YouTube and Loom use their embeds.
- `ui/today-data.ts` (`loadToday`), `ui/today-view.tsx`. Page: `/app` (day chosen with `?dia=N`).
