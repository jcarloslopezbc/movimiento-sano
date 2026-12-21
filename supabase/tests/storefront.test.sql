-- Storefront (odd/tasks/e3-payments.md S2, L19): before her first purchase a signed-in student
-- reads the title and months per period of every published program that has an offer on sale,
-- and nothing of unpublished programs or programs without offers.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000801', 'shopper@test.local');
insert into public.programs (id, slug, title, duration_weeks, is_published, months_per_period) values
  ('00000000-0000-0000-0000-00000000a801', 'store-open', 'En venta', 48, true, 3),
  ('00000000-0000-0000-0000-00000000a802', 'store-draft', 'Borrador', 48, false, 2),
  ('00000000-0000-0000-0000-00000000a803', 'store-off', 'Sin ofertas', 48, true, 2);
insert into public.program_offers (program_id, title, periods, price_mxn, access_months, is_active) values
  ('00000000-0000-0000-0000-00000000a801', 'Trimestre', 1, 990, 6, true),
  ('00000000-0000-0000-0000-00000000a802', 'Año', null, 4490, 15, true),
  ('00000000-0000-0000-0000-00000000a803', 'Apagada', 1, 990, 6, false);

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000801", "role": "authenticated"}';
select results_eq(
  $$select title, months_per_period::int from public.storefront_programs() where id::text like '00000000-0000-0000-0000-00000000a8%'$$,
  $$values ('En venta', 3)$$,
  'a student without enrollments reads the published programs that have an offer on sale');
select is(
  (select weeks_per_block from public.storefront_programs() where id = '00000000-0000-0000-0000-00000000a801'),
  4,
  'the storefront reads how many weeks each block lasts (S5 weeks in the price)');
select is_empty($$select * from public.programs where id = '00000000-0000-0000-0000-00000000a801'$$,
  'the programs table itself stays closed to her');
reset role;
set local role anon;
select throws_ok($$select * from public.storefront_programs()$$, '42501', null, 'anonymous visitors read no storefront');
reset role;

select * from finish();
rollback;
