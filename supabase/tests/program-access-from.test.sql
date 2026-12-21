-- Pre-sale (odd/tasks/e27-strength-launch.md S4): a program's "access from" date. A card checkout or
-- a confirmed transfer made before it starts on that date; after it (or without a date) on the
-- payment day; `ends_on` counts from that start; a future start grants nothing through RLS yet;
-- the storefront function returns the date and stays closed to anonymous visitors.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000a01', 'card-future@test.local'),
  ('00000000-0000-0000-0000-000000000a02', 'transfer-future@test.local'),
  ('00000000-0000-0000-0000-000000000a03', 'card-past@test.local'),
  ('00000000-0000-0000-0000-000000000a04', 'card-none@test.local'),
  ('00000000-0000-0000-0000-000000000a05', 'card-today@test.local'),
  ('00000000-0000-0000-0000-000000000ac0', 'coach@test.local');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-000000000ac0';
update public.payment_settings set transfer_enabled = true, clabe = '012180001234567891', bank = 'BBVA', recipient = 'Movimiento Sano';

insert into public.programs (id, slug, title, duration_weeks, is_published, access_from) values
  ('00000000-0000-0000-0000-00000000aa01', 'af-future', 'Preventa', 8, true, public.access_today() + 30),
  ('00000000-0000-0000-0000-00000000aa02', 'af-past', 'Ya abierto', 8, true, public.access_today() - 10),
  ('00000000-0000-0000-0000-00000000aa03', 'af-none', 'Sin fecha', 8, true, null),
  ('00000000-0000-0000-0000-00000000aa04', 'af-today', 'Abre hoy', 8, true, public.access_today());
insert into public.blocks (program_id, position, title)
select p.id, 1, 'Bloque 1' from public.programs p where p.slug in ('af-future', 'af-past', 'af-none', 'af-today');
insert into public.program_offers (id, program_id, title, periods, price_mxn, access_months) values
  ('00000000-0000-0000-0000-00000000ee01', '00000000-0000-0000-0000-00000000aa01', 'Todo', null, 998, 3),
  ('00000000-0000-0000-0000-00000000ee02', '00000000-0000-0000-0000-00000000aa02', 'Todo', null, 998, 3),
  ('00000000-0000-0000-0000-00000000ee03', '00000000-0000-0000-0000-00000000aa03', 'Todo', null, 998, 3),
  ('00000000-0000-0000-0000-00000000ee04', '00000000-0000-0000-0000-00000000aa04', 'Todo', null, 998, 3);

select set_config('t.today', public.access_today()::text, true);

-- A card checkout for a program whose access date is ahead starts on that date.
set local role service_role;
select public.record_checkout('cs_af_future', '00000000-0000-0000-0000-000000000a01', '00000000-0000-0000-0000-00000000ee01', 998, true);
select public.record_checkout('cs_af_past', '00000000-0000-0000-0000-000000000a03', '00000000-0000-0000-0000-00000000ee02', 998, true);
select public.record_checkout('cs_af_none', '00000000-0000-0000-0000-000000000a04', '00000000-0000-0000-0000-00000000ee03', 998, true);
select public.record_checkout('cs_af_today', '00000000-0000-0000-0000-000000000a05', '00000000-0000-0000-0000-00000000ee04', 998, true);
reset role;

select results_eq(
  $$select starts_on, ends_on, status::text from public.enrollments where user_id = '00000000-0000-0000-0000-000000000a01'$$,
  $$values (public.access_today() + 30, (public.access_today() + 30 + interval '3 months')::date - 1, 'active')$$,
  'a card purchase before the access date starts on it, and its end counts from that start');

-- A confirmed transfer does the same.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000a02", "role": "authenticated"}';
select public.request_transfer('00000000-0000-0000-0000-00000000ee01');
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000ac0", "role": "authenticated"}';
select public.confirm_transfer((select id from public.payments where user_id = '00000000-0000-0000-0000-000000000a02'));
reset role;
select results_eq(
  $$select starts_on, ends_on, source::text from public.enrollments where user_id = '00000000-0000-0000-0000-000000000a02'$$,
  $$values (public.access_today() + 30, (public.access_today() + 30 + interval '3 months')::date - 1, 'transfer')$$,
  'a confirmed transfer before the access date starts on it too');

select results_eq(
  $$select starts_on, ends_on from public.enrollments where user_id = '00000000-0000-0000-0000-000000000a03'$$,
  $$values (public.access_today(), (public.access_today() + interval '3 months')::date - 1)$$,
  'an access date already past leaves the start on the payment day');
select results_eq(
  $$select starts_on, ends_on from public.enrollments where user_id = '00000000-0000-0000-0000-000000000a04'$$,
  $$values (public.access_today(), (public.access_today() + interval '3 months')::date - 1)$$,
  'a program without an access date starts on the payment day');
select is(
  (select starts_on from public.enrollments where user_id = '00000000-0000-0000-0000-000000000a05'),
  public.access_today(),
  'an access date of today starts today');

select is((select count(*)::int from public.active_enrollments('00000000-0000-0000-0000-000000000a01')), 0,
  'a purchase waiting for its start date is no active enrollment yet');
select is((select count(*)::int from public.active_enrollments('00000000-0000-0000-0000-000000000a03')), 1,
  'a purchase starting today is active');

-- Students still read their own enrollment before it starts (the Today and storefront waiting states).
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000a01", "role": "authenticated"}';
select is((select starts_on from public.enrollments where status = 'active'), current_setting('t.today')::date + 30,
  'she reads her own waiting enrollment');
select is((select public.has_active_enrollment('00000000-0000-0000-0000-00000000aa01')), false,
  'and it opens nothing before the date');

-- The storefront function returns the date.
select results_eq(
  $$select id, access_from from public.storefront_programs() where id::text like '00000000-0000-0000-0000-00000000aa0%' order by title$$,
  $$values ('00000000-0000-0000-0000-00000000aa04'::uuid, current_setting('t.today')::date),
           ('00000000-0000-0000-0000-00000000aa01'::uuid, current_setting('t.today')::date + 30),
           ('00000000-0000-0000-0000-00000000aa03'::uuid, null::date),
           ('00000000-0000-0000-0000-00000000aa02'::uuid, current_setting('t.today')::date - 10)$$,
  'the storefront returns each program''s access date, null when it has none');
reset role;

set local role anon;
select throws_ok($$select * from public.storefront_programs()$$, '42501', null, 'anonymous visitors still cannot read the storefront');
reset role;

select * from finish();
rollback;
