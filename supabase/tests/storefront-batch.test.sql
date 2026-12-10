-- The storefront asks about every program on sale at once (odd/tasks/e18-membership.md L21):
-- next_purchasable_blocks gives, for the caller, what next_purchasable_block gives one by one.
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000e5801', 'ana@batch.test');
insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-0000000e58a1', 'batch-uno', 'Uno', 'core_sano', 8, true),
  ('00000000-0000-0000-0000-0000000e58a2', 'batch-dos', 'Dos', 'core_sano', 8, true);
insert into public.blocks (program_id, position, title)
  select p, g, 'Bloque ' || g
  from unnest(array['00000000-0000-0000-0000-0000000e58a1', '00000000-0000-0000-0000-0000000e58a2']::uuid[]) p, generate_series(1, 3) g;
insert into public.enrollments (user_id, program_id, status, starts_on, source, block_from, block_to)
  values ('00000000-0000-0000-0000-0000000e5801', '00000000-0000-0000-0000-0000000e58a1', 'active', current_date, 'manual', 1, 2);

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000e5801", "role": "authenticated"}';
select is(
  (select array_agg(row(program_id, next_block)::text order by next_block desc)
     from public.next_purchasable_blocks(array['00000000-0000-0000-0000-0000000e58a1', '00000000-0000-0000-0000-0000000e58a2']::uuid[])),
  array[row('00000000-0000-0000-0000-0000000e58a1'::uuid, 3)::text, row('00000000-0000-0000-0000-0000000e58a2'::uuid, 1)::text],
  'each program gets her next block to buy'
);
select is(
  (select next_block from public.next_purchasable_blocks(array['00000000-0000-0000-0000-0000000e58a1']::uuid[])),
  public.next_purchasable_block('00000000-0000-0000-0000-0000000e58a1'),
  'the same answer as next_purchasable_block'
);
reset role;
set local role anon;
select throws_ok($$select * from public.next_purchasable_blocks(array[]::uuid[])$$, '42501', null, 'anonymous visitors cannot call it');

select * from finish();
rollback;
