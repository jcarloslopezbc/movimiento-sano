-- Block counts of many programs at once (odd/tasks/e18-membership.md L17): the coach dashboard sizes
-- every active student's program with one call instead of one per program.
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-0000000e4801', 'counts-dos', 'Dos', 'core_sano', 8, true),
  ('00000000-0000-0000-0000-0000000e4802', 'counts-vacio', 'Vacío', 'core_sano', 8, true);
insert into public.blocks (program_id, position, title)
  select '00000000-0000-0000-0000-0000000e4801', g, 'Bloque ' || g from generate_series(1, 2) g;

select is(
  (select array_agg(row(program_id, block_count)::text order by block_count desc)
     from public.program_block_counts(array['00000000-0000-0000-0000-0000000e4801', '00000000-0000-0000-0000-0000000e4802']::uuid[])),
  array[row('00000000-0000-0000-0000-0000000e4801'::uuid, 2)::text, row('00000000-0000-0000-0000-0000000e4802'::uuid, 0)::text],
  'every asked program gets its block count, 0 without blocks'
);
select is(
  (select block_count from public.program_block_counts(array['00000000-0000-0000-0000-0000000e4801']::uuid[])),
  public.program_block_count('00000000-0000-0000-0000-0000000e4801'),
  'the same count as program_block_count'
);
set local role anon;
select throws_ok($$select * from public.program_block_counts(array[]::uuid[])$$, '42501', null, 'anonymous visitors cannot call it');

select * from finish();
rollback;
