# Seed content

`guia-anual.json` holds the content of `Guía Anual final.pdf` that has no open question with the client (docs/technical-spec.md §1.3, §9): the "Guía anual" program (unpublished), its 12 blocks (title, quote, goal, guidelines with the block's progression bullets under "Progresión del bloque", RPE, RIR when the guide gives one number, progression rule) with their 4 weeks (only block 3 has a weekly focus), and the 56 library videos (category, level, body zones or conditions, Bunny guid). Blocks whose progression rule is a judgement call carry a `reviewNote` (not stored): the coach reviews them in staging.

Not seeded until the client answers §1.3: the home routine, the other gym routines, the 48 daily workout videos of the blocks, the gym routine downloads, and per-level variants. Also not seeded: the library's "¿Cuándo usarlo?" texts (not extracted yet; `when_to_use_md` stays empty for the coach to fill).

`seed-content.ts` is idempotent and additive: it inserts only missing rows and never changes or removes stored ones, so a second run keeps the coach's edits. Program by slug; blocks and weeks by position (a block or week the coach deleted comes back on the next run); videos by Bunny guid (a stored video keeps its title and length; only missing ones are read from Bunny); library items by video (a video already in the library is left as the coach has it). Videos Bunny does not have or is still processing are skipped and listed, and the run exits with code 2: run it again later. `content-plan.ts` validates the JSON and maps it to rows (tests: `content-plan.test.ts`).

`rutina-gym-base.json` holds the base gym routine of `Rutina gym (4).pdf` in the standard routine format (odd/tasks/e2-routine-standard.md): one routine "Gimnasio base (8 semanas)" in the `guia-anual` program (environment `gym`, 8 weeks, weekly progression and final notes as its progression text) with 16 days (4 day types × week pairs 1-2, 3-4, 5-6, 7-8; the PDF's page 20 is titled "SEMANA 5 Y 6" but sits in the weeks 7-8 slot, loaded as weeks 7-8) and 96 exercise rows written in the CMS notation. Content is neutral: the PDF's personal name, log template, pilates class and messaging channel are left out, "send a video for review" becomes the row's review flag, and the optional treadmill walk is a last row of the lower-body days. **Assumption until the client confirms: level `intermediate`**, and the routine is **mapped to no block** (its bimester is still open, spec §1.3): map it from the CMS when decided. `routine-plan.ts` validates the JSON through the CMS domain parsers (tests: `routine-plan.test.ts`); `seed-content.ts` creates the catalog exercises it lacks (matched by name ignoring case, never edited) and the routine through the CMS repository. A routine with the same title already in the program is kept untouched ("kept"); one that fails half way is removed again.

```sh
# Local (values from `supabase status -o env`); add BUNNY_STREAM_API_KEY to seed the library.
SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SECRET_KEY=sb_secret_… BUNNY_STREAM_API_KEY=… pnpm seed:content
# Staging: the project's URL and a secret key, and --remote (the script refuses a non-local database without it).
SUPABASE_URL=https://….supabase.co SUPABASE_SECRET_KEY=… BUNNY_STREAM_API_KEY=… pnpm seed:content --remote
```

The secret key bypasses Row Level Security: use one created for this, and never commit it.
