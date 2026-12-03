# Seed content

`guia-anual.json` holds the content of `Guía Anual final.pdf` that has no open question with the client (docs/technical-spec.md §1.3, §9): the "Guía anual" program (unpublished), its 12 blocks (title, quote, goal, guidelines, RPE, RIR when the guide gives one number, progression rule) with their 4 weeks (only block 3 has a weekly focus), and the 56 library videos (category, level, body zones or conditions, Bunny guid). Blocks whose progression rule is a judgement call carry a `reviewNote` (not stored): the coach reviews them in staging.

Not seeded until the client answers §1.3: the routines (gym and home), the 48 daily workout videos of the blocks, the gym routine downloads, and per-level variants.

`seed-content.ts` is idempotent and additive: it inserts only missing rows (program by slug, blocks and weeks by position, library items by video, category and labels) and never changes or removes stored ones, so a second run keeps the coach's edits. Library videos are read from Bunny (title and length) and registered in `videos` once per guid, like the CMS picker. `content-plan.ts` validates the JSON and maps it to rows (tests: `content-plan.test.ts`).

```sh
# Local (values from `supabase status -o env`); add BUNNY_STREAM_API_KEY to seed the library.
SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SECRET_KEY=sb_secret_… BUNNY_STREAM_API_KEY=… pnpm seed:content
# Staging: the project's URL and a secret key, and --remote (the script refuses a non-local database without it).
SUPABASE_URL=https://….supabase.co SUPABASE_SECRET_KEY=… BUNNY_STREAM_API_KEY=… pnpm seed:content --remote
```

The secret key bypasses Row Level Security: use one created for this, and never commit it.
