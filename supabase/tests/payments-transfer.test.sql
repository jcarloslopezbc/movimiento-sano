-- Bank transfers (odd/tasks/e3-payments.md S4, S8): staff configure the transfer details; a
-- signed-in student requests a transfer of an offer and gets a pending payment with a reference;
-- staff confirm it (same grant as a card) or reject it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000701', 'transfer@test.local'),
  ('00000000-0000-0000-0000-000000000702', 'other@test.local'),
  ('00000000-0000-0000-0000-0000000007c0', 'coach@test.local');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-0000000007c0';
insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-00000000a701', 'transfer-test', 'Transferencia', 'annual_guide', 48, true),
  ('00000000-0000-0000-0000-00000000a702', 'transfer-draft', 'Borrador', 'annual_guide', 48, false);
-- The program has its 12 blocks: grants and unlocks read the program's real block count.
insert into public.blocks (program_id, position, title)
select '00000000-0000-0000-0000-00000000a701', n, 'Bloque ' || n from generate_series(1, 12) as n;
insert into public.program_offers (id, program_id, title, periods, price_mxn, access_months, is_active) values
  ('00000000-0000-0000-0000-00000000e701', '00000000-0000-0000-0000-00000000a701', 'Bimestre', 1, 990, 6, true),
  ('00000000-0000-0000-0000-00000000e702', '00000000-0000-0000-0000-00000000a701', 'Inactiva', 2, 1790, 6, false),
  ('00000000-0000-0000-0000-00000000e703', '00000000-0000-0000-0000-00000000a702', 'Borrador', null, 4490, 15, true),
  ('00000000-0000-0000-0000-00000000e704', '00000000-0000-0000-0000-00000000a701', 'Año', null, 4490, 15, true);

-- Start from the shipped state of the one settings row (a local database may hold e2e data).
update public.payment_settings set transfer_enabled = false, clabe = null, bank = null, recipient = null;

-- S8: transfer details, off until staff set them.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000701", "role": "authenticated"}';
select results_eq($$select transfer_enabled, clabe, bank, recipient from public.payment_settings$$,
  $$values (false, null::text, null::text, null::text)$$, 'transfers start disabled with no details');
select throws_ok($$select public.request_transfer('00000000-0000-0000-0000-00000000e701')$$, '55000', null,
  'a transfer cannot be requested while transfers are disabled');
select is_empty($$update public.payment_settings set recipient = 'Otra' returning 1$$,
  'a student cannot change the transfer details');
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000007c0", "role": "authenticated"}';
select throws_ok($$update public.payment_settings set transfer_enabled = true, clabe = '123'$$, '23514', null,
  'a CLABE has 18 digits');
select throws_ok($$update public.payment_settings set transfer_enabled = true$$, '23514', null,
  'transfers cannot be enabled without CLABE, bank and recipient');
select lives_ok(
  $$update public.payment_settings set transfer_enabled = true, clabe = '012180001234567891', bank = 'BBVA', recipient = 'Movimiento Sano'$$,
  'staff set the transfer details');
select throws_ok($$insert into public.payment_settings (transfer_enabled) values (false)$$, '42501', null,
  'staff edit the one row of transfer details, they add none');
reset role;
select throws_ok($$insert into public.payment_settings (transfer_enabled) values (false)$$, '23505', null,
  'there is one row of transfer details');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000701", "role": "authenticated"}';
select results_eq($$select clabe, bank, recipient from public.payment_settings$$,
  $$values ('012180001234567891', 'BBVA', 'Movimiento Sano')$$, 'a signed-in student reads the transfer details');
reset role;
set local role anon;
select throws_ok($$select * from public.payment_settings$$, '42501', null, 'anonymous visitors read no transfer details');
reset role;

-- S4: a student requests a transfer.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000701", "role": "authenticated"}';
select results_eq(
  $$select provider, status::text, amount_mxn, user_id, offer_periods::int, access_months::int
    from public.request_transfer('00000000-0000-0000-0000-00000000e701')$$,
  $$values ('transfer', 'pending', 990::numeric(10, 2), '00000000-0000-0000-0000-000000000701'::uuid, 1, 6)$$,
  'a transfer request is a pending payment for the offer''s price');
select matches((select provider_session_id from public.payments), '^MS-[0-9A-F]{8}$',
  'it carries a reference for the transfer concept');
select is((select count(*)::int from public.enrollments), 0, 'a pending transfer grants nothing');
select is(
  (select provider_session_id from public.request_transfer('00000000-0000-0000-0000-00000000e701')),
  (select provider_session_id from public.payments),
  'asking again for the same offer returns the same pending transfer');
select is((select count(*)::int from public.payments), 1, 'asking again creates no second payment');
select throws_ok($$select public.request_transfer('00000000-0000-0000-0000-00000000e702')$$, 'P0002', null,
  'an inactive offer cannot be requested');
select throws_ok($$select public.request_transfer('00000000-0000-0000-0000-00000000e703')$$, 'P0002', null,
  'an offer of an unpublished program cannot be requested');
select throws_ok($$select public.confirm_transfer((select id from public.payments limit 1))$$, '42501', null,
  'a student cannot confirm her own transfer');
reset role;
set local role anon;
select throws_ok($$select public.request_transfer('00000000-0000-0000-0000-00000000e701')$$, '42501', null,
  'anonymous visitors cannot request a transfer');
reset role;

-- Staff confirm: the same grant as a card.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000007c0", "role": "authenticated"}';
select is((select status::text from public.confirm_transfer((select id from public.payments where user_id = '00000000-0000-0000-0000-000000000701'))),
  'paid', 'staff confirm a received transfer');
reset role;
select results_eq(
  $$select status::text, source::text, block_from::int, block_to::int, starts_on, ends_on, stripe_ref
    from public.enrollments where user_id = '00000000-0000-0000-0000-000000000701'$$,
  $$values ('active', 'transfer', 1, 2, public.access_today(), (public.access_today() + interval '6 months')::date - 1, null::text)$$,
  'a confirmed transfer grants blocks 1-2 for 6 months, source transfer');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000007c0", "role": "authenticated"}';
select is((select status::text from public.confirm_transfer((select id from public.payments where user_id = '00000000-0000-0000-0000-000000000701'))),
  'paid', 'confirming again changes nothing');
reset role;
select is((select count(*)::int from public.enrollments where user_id = '00000000-0000-0000-0000-000000000701'), 1,
  'confirming again grants nothing new');

-- The next request continues after the blocks bought; a rejected one grants nothing.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000701", "role": "authenticated"}';
select isnt(
  (select provider_session_id from public.request_transfer('00000000-0000-0000-0000-00000000e701')),
  (select provider_session_id from public.payments where status = 'paid' and user_id = '00000000-0000-0000-0000-000000000701'),
  'after a confirmed transfer a new request gets a new reference');
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000007c0", "role": "authenticated"}';
select is((select status::text from public.reject_transfer((select id from public.payments where status = 'pending' and user_id = '00000000-0000-0000-0000-000000000701'))),
  'failed', 'staff reject a transfer that never arrived');
select is((select status::text from public.confirm_transfer((select id from public.payments where status = 'failed' and user_id = '00000000-0000-0000-0000-000000000701'))),
  'failed', 'a rejected transfer cannot be confirmed afterwards');
reset role;
select is((select count(*)::int from public.enrollments where user_id = '00000000-0000-0000-0000-000000000701'), 1,
  'a rejected transfer grants nothing');

-- Nothing left to buy: no request.
insert into public.enrollments (user_id, program_id, status, starts_on, ends_on, source) values
  ('00000000-0000-0000-0000-000000000702', '00000000-0000-0000-0000-00000000a701', 'active', public.access_today(), null, 'manual');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000702", "role": "authenticated"}';
select throws_ok($$select public.request_transfer('00000000-0000-0000-0000-00000000e704')$$, '23514', null,
  'a student who owns the whole program cannot request another transfer');
select is((select count(*)::int from public.payments), 0, 'a student reads none of the others'' transfers');

-- Transfers are refused again when staff disable them.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000007c0", "role": "authenticated"}';
update public.payment_settings set transfer_enabled = false;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000701", "role": "authenticated"}';
select throws_ok($$select public.request_transfer('00000000-0000-0000-0000-00000000e701')$$, '55000', null,
  'a transfer cannot be requested once staff disable transfers');
reset role;

-- The service role checkout path still records Stripe payments.
set local role service_role;
select is((select provider from public.record_checkout('cs_card', '00000000-0000-0000-0000-000000000702', '00000000-0000-0000-0000-00000000e701', 990, false)),
  'stripe', 'card checkouts stay Stripe payments');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000007c0", "role": "authenticated"}';
select throws_ok($$select public.confirm_transfer((select id from public.payments where provider_session_id = 'cs_card'))$$, 'P0002', null,
  'staff cannot confirm a card payment as a transfer');
reset role;

-- A second confirmed transfer continues after the blocks bought; reject guards.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000007c0", "role": "authenticated"}';
update public.payment_settings set transfer_enabled = true;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000701", "role": "authenticated"}';
select public.request_transfer('00000000-0000-0000-0000-00000000e701');
select throws_ok($$select public.reject_transfer((select id from public.payments where status = 'pending'))$$, '42501', null,
  'a student cannot reject her own transfer');
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000007c0", "role": "authenticated"}';
select public.confirm_transfer((select id from public.payments where status = 'pending' and user_id = '00000000-0000-0000-0000-000000000701'));
reset role;
select results_eq(
  $$select block_from::int, block_to::int from public.enrollments
    where user_id = '00000000-0000-0000-0000-000000000701' order by block_from$$,
  $$values (1, 2), (3, 4)$$,
  'a second confirmed transfer grants blocks 3-4');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000007c0", "role": "authenticated"}';
select is(
  (select status::text from public.reject_transfer((select id from public.payments
     where user_id = '00000000-0000-0000-0000-000000000701' and provider = 'transfer' and status = 'paid' limit 1))),
  'paid', 'rejecting a confirmed transfer leaves it paid');
select throws_ok($$select public.reject_transfer((select id from public.payments where provider_session_id = 'cs_card'))$$, 'P0002', null,
  'staff cannot reject a card payment as a transfer');
reset role;

select * from finish();
rollback;
