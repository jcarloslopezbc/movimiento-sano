-- Launch prices (odd/tasks/e27-strength-launch.md S5): an offer can carry a promo price valid through
-- a date (inclusive, Mexico City). `offer_price` is the one rule for the price in force; a transfer
-- records it and a card payment is recorded at the amount quoted when she started it, so a promo
-- that ends before she pays does not change what she was quoted.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000b01', 'promo-a@test.local'),
  ('00000000-0000-0000-0000-000000000b02', 'promo-b@test.local'),
  ('00000000-0000-0000-0000-000000000bc0', 'coach@test.local');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-000000000bc0';
update public.payment_settings set transfer_enabled = true, clabe = '012180001234567891', bank = 'BBVA', recipient = 'Movimiento Sano';
insert into public.programs (id, slug, title, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-00000000ab01', 'promo-test', 'Promo', 8, true);
insert into public.blocks (program_id, position, title)
select '00000000-0000-0000-0000-00000000ab01', n, 'Bloque ' || n from generate_series(1, 12) as n;
insert into public.program_offers (id, program_id, title, periods, price_mxn, access_months, promo_price_mxn, promo_until) values
  ('00000000-0000-0000-0000-00000000ef01', '00000000-0000-0000-0000-00000000ab01', 'Sin promo', 1, 998, 3, null, null),
  ('00000000-0000-0000-0000-00000000ef02', '00000000-0000-0000-0000-00000000ab01', 'Hoy', 2, 998, 3, 899, public.access_today()),
  ('00000000-0000-0000-0000-00000000ef03', '00000000-0000-0000-0000-00000000ab01', 'Futuro', 3, 998, 3, 899, public.access_today() + 5),
  ('00000000-0000-0000-0000-00000000ef04', '00000000-0000-0000-0000-00000000ab01', 'Ayer', 4, 998, 3, 899, public.access_today() - 1);

select is((select public.offer_price(o) from public.program_offers o where id = '00000000-0000-0000-0000-00000000ef01'), 998::numeric,
  'an offer without a promo is priced at its regular price');
select is((select public.offer_price(o) from public.program_offers o where id = '00000000-0000-0000-0000-00000000ef02'), 899::numeric,
  'the promo applies through its last day, inclusive');
select is((select public.offer_price(o) from public.program_offers o where id = '00000000-0000-0000-0000-00000000ef03'), 899::numeric,
  'the promo applies before its last day');
select is((select public.offer_price(o) from public.program_offers o where id = '00000000-0000-0000-0000-00000000ef04'), 998::numeric,
  'the day after the promo only the regular price applies');

select throws_ok($$update public.program_offers set promo_until = null where id = '00000000-0000-0000-0000-00000000ef03'$$, '23514', null,
  'a promo price needs its last day');
select throws_ok($$update public.program_offers set promo_price_mxn = null where id = '00000000-0000-0000-0000-00000000ef03'$$, '23514', null,
  'a promo last day needs its price');
select throws_ok($$update public.program_offers set promo_price_mxn = 998 where id = '00000000-0000-0000-0000-00000000ef03'$$, '23514', null,
  'a promo price is below the regular price');

-- A student reads the price in force through the offers she can see (her role cannot run access_today itself).
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000b01", "role": "authenticated"}';
select is((select public.offer_price(o) from public.program_offers o where id = '00000000-0000-0000-0000-00000000ef02'), 899::numeric,
  'a student reads the price in force of an offer on sale');
reset role;

-- A transfer records the price in force when it is requested.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000b01", "role": "authenticated"}';
select is((select amount_mxn from public.request_transfer('00000000-0000-0000-0000-00000000ef02')), 899::numeric,
  'a transfer requested during the promo records the promo price');
reset role;

-- A card checkout is recorded at the amount quoted when she started it.
select is((select amount_mxn from public.record_checkout('cs_promo_quote', '00000000-0000-0000-0000-000000000b02', '00000000-0000-0000-0000-00000000ef03', 899, false)), 899::numeric,
  'a card checkout quoted at the promo price is recorded at that amount');

-- The promo ends before staff confirm: the quoted amount stays; a new request pays the regular price.
update public.program_offers set promo_until = public.access_today() - 1 where id = '00000000-0000-0000-0000-00000000ef02';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000bc0", "role": "authenticated"}';
select is((select amount_mxn from public.confirm_transfer((select id from public.payments where user_id = '00000000-0000-0000-0000-000000000b01'))), 899::numeric,
  'a transfer requested during the promo keeps its amount when it is confirmed after the promo ends');
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000b02", "role": "authenticated"}';
select is((select amount_mxn from public.request_transfer('00000000-0000-0000-0000-00000000ef02')), 998::numeric,
  'a transfer requested after the promo records the regular price');
reset role;

-- Definer function: closed to visitors without a session, like the project's other definer functions.
select ok(not has_function_privilege('anon', 'public.offer_price(public.program_offers)', 'execute'), 'anon cannot run offer_price');
select ok(has_function_privilege('authenticated', 'public.offer_price(public.program_offers)', 'execute'), 'a signed-in student can run offer_price');

select * from finish();
rollback;
