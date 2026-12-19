# Seed content

`guia-anual.json` holds the content of `Guía Anual final.pdf` that has no open question with the client (docs/technical-spec.md §1.3, §9): the "Guía anual" program (unpublished), its 12 blocks (title, quote, goal, guidelines with the block's progression bullets under "Progresión del bloque", RPE, RIR when the guide gives one number, progression rule) with their 4 weeks (only block 3 has a weekly focus), and the 56 library videos (category, level, body zones or conditions, Bunny guid). Blocks whose progression rule is a judgement call carry a `reviewNote` (not stored): the coach reviews them in staging.

The seed is a starting point, not a copy of the PDFs (spec §1.3): the coach configures the rest in the CMS. Not seeded: home routines, other gym routines and per-level variants, the 48 daily workout videos of the blocks, and the library's "¿Cuándo usarlo?" texts (`when_to_use_md` stays empty). Gym routine downloads are out of scope (spec §1.2).

`seed-content.ts` is idempotent and additive: it inserts only missing rows and never changes or removes stored ones, so a second run keeps the coach's edits. Program by slug; blocks and weeks by position (a block or week the coach deleted comes back on the next run); videos by Bunny guid (a stored video keeps its title and length; only missing ones are read from Bunny); library items by video (a video already in the library is left as the coach has it). Videos Bunny does not have or is still processing are skipped and listed, and the run exits with code 2: run it again later. `content-plan.ts` validates the JSON and maps it to rows (tests: `content-plan.test.ts`).

`rutina-gym-base.json` holds the base gym routine of `Rutina gym (4).pdf` in the standard routine format (odd/tasks/e2-routine-standard.md): one routine "Gimnasio base (8 semanas)" in the `guia-anual` program (environment `gym`, 8 weeks, weekly progression and final notes as its progression text) with 16 days (4 day types × week pairs 1-2, 3-4, 5-6, 7-8; the PDF's page 20 is titled "SEMANA 5 Y 6" but sits in the weeks 7-8 slot, loaded as weeks 7-8) and 96 exercise rows written in the CMS notation. Content is neutral: the PDF's personal name, log template, pilates class and messaging channel are left out, "send a video for review" becomes the row's review flag, and the optional treadmill walk is a last row of the lower-body days. **Assumption until the client confirms: level `intermediate`**, and the routine is **mapped to no block**: the coach maps it from the CMS (and changes its level there). `routine-plan.ts` validates the JSON through the CMS domain parsers (tests: `routine-plan.test.ts`); `seed-content.ts` creates the catalog exercises it lacks (matched by name ignoring case, never edited) and the routine through the CMS repository. A routine with the same title already in the program is kept untouched ("kept"): the title is the seed's key, so a routine renamed in the CMS is seeded again as a new copy on the next run. One that fails half way is removed again (if that removal fails, the run says so: delete it in the CMS before running again). The routine needs Node 22.15 or newer; on an older Node only the routine is skipped (exit code 2).

```sh
# Local (values from `supabase status -o env`); add BUNNY_STREAM_API_KEY to seed the library.
SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SECRET_KEY=sb_secret_… BUNNY_STREAM_API_KEY=… pnpm seed:content
# Staging: the project's URL and a secret key, and --remote (the script refuses a non-local database without it).
SUPABASE_URL=https://….supabase.co SUPABASE_SECRET_KEY=… BUNNY_STREAM_API_KEY=… pnpm seed:content --remote
```

The secret key bypasses Row Level Security: use one created for this, and never commit it.

## Demo program

`pnpm seed:demo [--remote] [--wipe]` loads the "Mujer Fuerte" demo (`odd/tasks/e10-demo-content.md`): one home and one gym routine for every level, a random Bunny video on each home day, on each exercise (its demo) and on the welcome. `--wipe` first deletes content, payments, enrollments and student history (accounts are kept). It needs `BUNNY_STREAM_API_KEY`.

`pnpm seed:demo-patch [--remote]` brings a demo loaded earlier up to date in place, without deleting anything: empty home days get the exercises of the gym day of their week, gym days lose their day video, and gym exercises without a demo get a random Bunny video. With `--collapse-levels` it instead turns the basic home and gym routines into routines for every level and deletes the intermediate and advanced copies; it stops when workout sessions were logged on them, unless `--drop-history` is also given. Both runs can be repeated safely. With `--monthly-videos` it instead puts the real monthly classes on the home days: the Bunny collections listed in `demo-patch.ts` (`MONTHLY_VIDEOS`: March, August, October and November 2025, two weeks each), Monday, Tuesday, Thursday and Friday on days 1, 2, 4 and 5, the month's Wednesday or mobility class on day 3 (no video when it has none), and October's "BIENVENIDA" as the welcome video; it stops without changes if any of those videos is missing or still processing in Bunny.

From fish, run them through bash so the env files load:

```sh
bash -c 'set -a; . ./.env.local; . ./.env.staging.local; set +a; SUPABASE_URL="$STAGING_SUPABASE_URL" SUPABASE_SECRET_KEY="${STAGING_SUPABASE_SECRET_KEY:-$SUPABASE_SECRET_KEY}" pnpm seed:demo-patch --remote'
```
