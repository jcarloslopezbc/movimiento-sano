# program

Training content edited by the coach in the CMS: programs, their 12 blocks and each block's 4 weeks (`docs/technical-spec.md` §4.1, §7). Routines, days, exercises and the library follow the same pattern as their CMS screens arrive.

- `domain/`: types, enums (mirror the database), `parseProgramInput`, `parseBlockInput`, `parseWeekInput` (every field problem at once: `required`, `invalid`, `out_of_range`) and `reorder` for drag-and-drop.
- `application/`: the `ContentRepository` port and the CMS use cases `saveProgram`, `saveBlock`, `saveWeek` (create or update), `deleteProgram`, `deleteBlock`, `deleteWeek` and `moveBlock(programId, blockId, toIndex, seenOrder?)` (finds the block by id; `stale` when the order the coach saw no longer matches). Results: `saved`, `invalid` (field errors), `slug_taken` / `position_taken`, `in_use` (a program with enrollments), `stale` (the order changed meanwhile), `invalid_move`, `forbidden`, `not_found`, `unavailable`.
- `infrastructure/`: `createSupabaseContentRepository(supabase)`. Pass the request's server client: RLS lets only coach and admin write, so a student's write is `forbidden` or touches no row (`not_found`).

Database side: `supabase/migrations/*_content_and_enrollments.sql` (tables, drip, RLS) and `*_content_block_order.sql` (`set_block_order(program, ordered)`: renumbers every block 1..n atomically, staff only). Tests: `supabase/tests/content.test.sql`, `supabase/tests/content-order.test.sql` (pgTAP) and the unit tests next to each module.
