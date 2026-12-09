-- Payments (odd/tasks/e3-payments.md S3, S4, S7): a paid checkout grants the student's next block
-- range once, OXXO stays pending until paid, a failed voucher grants nothing, only the service role
-- records checkouts, students read their own payments, and offers never exceed the program.
begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

-- Fixtures (as postgres): one published program with three offers.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000601', 'card@test.local'),
  ('00000000-0000-0000-0000-000000000602', 'oxxo@test.local'),
  ('00000000-0000-0000-0000-000000000603', 'year@test.local'),
  ('00000000-0000-0000-0000-000000000604', 'late@test.local'),
  ('00000000-0000-0000-0000-000000000605', 'gone@test.local'),
  ('00000000-0000-0000-0000-000000000606', 'refunded@test.local'),
  ('00000000-0000-0000-0000-0000000006c0', 'coach@test.local');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-0000000006c0';
insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-00000000a601', 'payments-test', 'Pagos', 'annual_guide', 48, true);
-- The program has its 12 blocks: grants and unlocks read the program's real block count.
insert into public.blocks (program_id, position, title)
select '00000000-0000-0000-0000-00000000a601', n, 'Bloque ' || n from generate_series(1, 12) as n;
insert into public.program_offers (id, program_id, title, periods, price_mxn, access_months) values
  ('00000000-0000-0000-0000-00000000e601', '00000000-0000-0000-0000-00000000a601', 'Bimestre', 1, 990, 6),
  ('00000000-0000-0000-0000-00000000e602', '00000000-0000-0000-0000-00000000a601', 'Semestre', 3, 2490, 9),
  ('00000000-0000-0000-0000-00000000e603', '00000000-0000-0000-0000-00000000a601', 'Año', null, 4490, 15);
-- A student whose blocks 1-10 expired continues at block 11 (L4: "Sigue donde se quedó").
insert into public.enrollments (user_id, program_id, status, starts_on, ends_on, source, block_from, block_to) values
  ('00000000-0000-0000-0000-000000000604', '00000000-0000-0000-0000-00000000a601', 'expired',
   public.access_today() - 400, public.access_today() - 30, 'manual', 1, 10);
-- Refunded and pending enrollments do not count as bought.
insert into public.enrollments (user_id, program_id, status, starts_on, ends_on, source, block_from, block_to) values
  ('00000000-0000-0000-0000-000000000606', '00000000-0000-0000-0000-00000000a601', 'refunded',
   public.access_today() - 100, null, 'manual', 1, 2),
  ('00000000-0000-0000-0000-000000000606', '00000000-0000-0000-0000-00000000a601', 'pending',
   public.access_today() - 50, null, 'manual', 3, 4);

-- Only the service role records checkouts.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000601", "role": "authenticated"}';
select throws_ok(
  $$select public.record_checkout('cs_forged', '00000000-0000-0000-0000-000000000601', '00000000-0000-0000-0000-00000000e603', 0, true)$$,
  '42501', null, 'a student cannot record a checkout');
select throws_ok(
  $$insert into public.payments (user_id, program_id, provider_session_id, amount_mxn, access_months)
    values ('00000000-0000-0000-0000-000000000601', '00000000-0000-0000-0000-00000000a601', 'cs_forged', 0, 15)$$,
  '42501', null, 'a student cannot insert a payment');
select throws_ok($$select public.fail_checkout('cs_forged')$$, '42501', null, 'a student cannot fail a checkout');
reset role;

-- S3: a paid card checkout grants the first bimester.
set local role service_role;
select is((select status::text from public.record_checkout('cs_card_1', '00000000-0000-0000-0000-000000000601', '00000000-0000-0000-0000-00000000e601', 990, true)),
  'paid', 'a paid checkout is recorded as paid');
select results_eq(
  $$select status::text, source::text, block_from::int, block_to::int, starts_on, ends_on, stripe_ref
    from public.enrollments where user_id = '00000000-0000-0000-0000-000000000601'$$,
  $$values ('active', 'stripe', 1, 2, public.access_today(), (public.access_today() + interval '6 months')::date - 1, 'cs_card_1')$$,
  'it grants blocks 1-2 from today for the offer''s 6 access months');
select is(
  (select p.enrollment_id from public.payments p where p.provider_session_id = 'cs_card_1'),
  (select e.id from public.enrollments e where e.user_id = '00000000-0000-0000-0000-000000000601'),
  'the payment points to the enrollment it granted');
select results_eq(
  $$select program_id, offer_id, offer_periods::int, access_months::int, amount_mxn, provider
    from public.payments where provider_session_id = 'cs_card_1'$$,
  $$values ('00000000-0000-0000-0000-00000000a601'::uuid, '00000000-0000-0000-0000-00000000e601'::uuid, 1, 6, 990::numeric(10, 2), 'stripe')$$,
  'the payment keeps the program, the offer and a copy of its periods and access months');

-- S3: the same event again changes nothing.
select is((select status::text from public.record_checkout('cs_card_1', '00000000-0000-0000-0000-000000000601', '00000000-0000-0000-0000-00000000e601', 990, true)),
  'paid', 'a replayed checkout returns the recorded payment');
select is((select count(*)::int from public.enrollments where user_id = '00000000-0000-0000-0000-000000000601'), 1,
  'a replayed checkout grants nothing new');
select is((select count(*)::int from public.payments where provider_session_id = 'cs_card_1'), 1,
  'a replayed checkout records one payment');

-- S7 (A2): the next purchase continues after the last block bought.
select public.record_checkout('cs_card_2', '00000000-0000-0000-0000-000000000601', '00000000-0000-0000-0000-00000000e602', 2490, true);
select results_eq(
  $$select block_from::int, block_to::int, ends_on from public.enrollments
    where user_id = '00000000-0000-0000-0000-000000000601' and stripe_ref = 'cs_card_2'$$,
  $$values (3, 8, (public.access_today() + interval '9 months')::date - 1)$$,
  'a semester after a bimester grants blocks 3-8 with its own access months');
select public.record_checkout('cs_card_3', '00000000-0000-0000-0000-000000000601', '00000000-0000-0000-0000-00000000e603', 4490, true);
select results_eq(
  $$select block_from::int, block_to::int from public.enrollments
    where user_id = '00000000-0000-0000-0000-000000000601' and stripe_ref = 'cs_card_3'$$,
  $$values (9, 12)$$,
  'the year offer after blocks 1-8 grants the rest of the program, 9-12');

-- Nothing left to buy: the payment is kept for a refund, no enrollment is created.
select is((select status::text from public.record_checkout('cs_card_4', '00000000-0000-0000-0000-000000000601', '00000000-0000-0000-0000-00000000e601', 990, true)),
  'unfulfilled', 'a paid checkout with nothing left to buy is unfulfilled');
select is((select count(*)::int from public.enrollments where user_id = '00000000-0000-0000-0000-000000000601'), 3,
  'an unfulfilled checkout grants nothing');
select is((select enrollment_id from public.payments where provider_session_id = 'cs_card_4'), null,
  'an unfulfilled payment points to no enrollment');

-- The year offer as a first purchase is the whole program.
select public.record_checkout('cs_year', '00000000-0000-0000-0000-000000000603', '00000000-0000-0000-0000-00000000e603', 4490, true);
select results_eq(
  $$select block_from, block_to, ends_on from public.enrollments where user_id = '00000000-0000-0000-0000-000000000603'$$,
  $$values (null::smallint, null::smallint, (public.access_today() + interval '15 months')::date - 1)$$,
  'the year offer as a first purchase grants the whole program');

-- L4: an expired student continues where she left off; a semester from block 11 stops at 12.
select public.record_checkout('cs_late', '00000000-0000-0000-0000-000000000604', '00000000-0000-0000-0000-00000000e602', 2490, true);
select results_eq(
  $$select block_from::int, block_to::int, status::text from public.enrollments
    where user_id = '00000000-0000-0000-0000-000000000604' and stripe_ref = 'cs_late'$$,
  $$values (11, 12, 'active')$$,
  'after blocks 1-10 expired, a semester grants blocks 11-12');

-- S4: OXXO stays pending without access until paid.
select is((select status::text from public.record_checkout('cs_oxxo', '00000000-0000-0000-0000-000000000602', '00000000-0000-0000-0000-00000000e601', 990, false)),
  'pending', 'an unpaid OXXO checkout is pending');
select is((select count(*)::int from public.enrollments where user_id = '00000000-0000-0000-0000-000000000602'), 0,
  'a pending checkout grants nothing');
select is((select status::text from public.record_checkout('cs_oxxo', '00000000-0000-0000-0000-000000000602', '00000000-0000-0000-0000-00000000e601', 990, false)),
  'pending', 'a replayed pending checkout stays pending');
select is((select status::text from public.record_checkout('cs_oxxo', '00000000-0000-0000-0000-000000000602', '00000000-0000-0000-0000-00000000e601', 990, true)),
  'paid', 'the voucher paid turns the checkout paid');
select results_eq(
  $$select block_from::int, block_to::int, status::text from public.enrollments where user_id = '00000000-0000-0000-0000-000000000602'$$,
  $$values (1, 2, 'active')$$,
  'the paid voucher grants blocks 1-2');

-- S4: a failed voucher grants nothing; a paid checkout cannot fail afterwards.
select public.record_checkout('cs_oxxo_2', '00000000-0000-0000-0000-000000000602', '00000000-0000-0000-0000-00000000e601', 990, false);
select is((select status::text from public.fail_checkout('cs_oxxo_2')), 'failed', 'a failed voucher marks the checkout failed');
select is((select count(*)::int from public.enrollments where user_id = '00000000-0000-0000-0000-000000000602'), 1,
  'a failed voucher grants nothing');
select is((select status::text from public.record_checkout('cs_oxxo_2', '00000000-0000-0000-0000-000000000602', '00000000-0000-0000-0000-00000000e601', 990, true)),
  'failed', 'a failed checkout is not granted by a later event');
select is((select status::text from public.fail_checkout('cs_oxxo')), 'paid', 'a paid checkout does not fail afterwards');
select is((select count(*)::int from public.fail_checkout('cs_unknown')), 0, 'failing an unknown checkout does nothing');

-- Granting a payment again changes nothing.
select is((select status::text from public.grant_payment((select id from public.payments where provider_session_id = 'cs_year'))),
  'paid', 'granting a paid payment again keeps it paid');
-- A checkout without a buyer is refused.
select throws_ok(
  $$select public.record_checkout('cs_nobody', null, '00000000-0000-0000-0000-00000000e601', 990, true)$$,
  '22004', null, 'a checkout without a buyer is refused');

-- Refunded and pending enrollments are not bought blocks: the purchase starts at block 1.
select public.record_checkout('cs_refunded', '00000000-0000-0000-0000-000000000606', '00000000-0000-0000-0000-00000000e601', 990, true);
select results_eq(
  $$select block_from::int, block_to::int from public.enrollments
    where user_id = '00000000-0000-0000-0000-000000000606' and stripe_ref = 'cs_refunded'$$,
  $$values (1, 2)$$,
  'refunded and pending enrollments do not move the next purchase');

-- A voucher paid after its buyer's account was deleted grants nothing and is kept for a refund.
select public.record_checkout('cs_gone', '00000000-0000-0000-0000-000000000605', '00000000-0000-0000-0000-00000000e601', 990, false);
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-000000000605';
set local role service_role;
select is((select status::text from public.record_checkout('cs_gone', '00000000-0000-0000-0000-000000000605', '00000000-0000-0000-0000-00000000e601', 990, true)),
  'unfulfilled', 'a voucher paid after its buyer was deleted is unfulfilled');
select is((select count(*)::int from public.enrollments where stripe_ref = 'cs_gone'), 0,
  'a voucher of a deleted buyer grants nothing');

-- An unknown offer is refused.
select throws_ok(
  $$select public.record_checkout('cs_bad', '00000000-0000-0000-0000-000000000602', '00000000-0000-0000-0000-00000000e699', 990, true)$$,
  'P0002', null, 'a checkout of an unknown offer is refused');
reset role;

-- Students read only their own payments; staff read all.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000602", "role": "authenticated"}';
select results_eq($$select provider_session_id from public.payments order by provider_session_id$$,
  $$values ('cs_oxxo'), ('cs_oxxo_2')$$, 'a student reads only her own payments');
select throws_ok($$update public.payments set status = 'paid' where provider_session_id = 'cs_oxxo_2'$$, '42501', null,
  'a student cannot change a payment');
select is(public.next_purchasable_block('00000000-0000-0000-0000-00000000a601'), 3,
  'next_purchasable_block still answers for the caller');
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000006c0", "role": "authenticated"}';
select is((select count(*)::int from public.payments where program_id = '00000000-0000-0000-0000-00000000a601'), 10,
  'staff read every payment');
reset role;
set local role anon;
select throws_ok($$select count(*) from public.payments$$, '42501', null, 'anonymous visitors read no payments');
reset role;

-- S7 (A3, E17): an offer may name more blocks than the program has; the grant stops at its last block.
select lives_ok(
  $$insert into public.program_offers (program_id, title, periods, price_mxn, access_months)
    values ('00000000-0000-0000-0000-00000000a601', 'Siete', 7, 1, 1)$$,
  'an offer of 7 bimesters (14 blocks) is accepted: the grant stops at the last block');
select lives_ok(
  $$insert into public.program_offers (program_id, title, periods, price_mxn, access_months)
    values ('00000000-0000-0000-0000-00000000a601', 'Seis', 6, 1, 1)$$,
  'an offer of 6 bimesters (12 blocks) is accepted');
select lives_ok(
  $$update public.program_offers set periods = 8 where id = '00000000-0000-0000-0000-00000000e602'$$,
  'an existing offer can grow past 12 blocks');
select lives_ok(
  $$update public.programs set months_per_period = 3 where id = '00000000-0000-0000-0000-00000000a601'$$,
  'months per period can grow: the grant stops at the last block');
select lives_ok(
  $$update public.programs set months_per_period = 1 where id = '00000000-0000-0000-0000-00000000a601'$$,
  'a change that keeps every offer within the program is accepted');

select * from finish();
rollback;
