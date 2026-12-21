-- Guest checkout (odd/tasks/app-launch-sale.md T2, T3): a paid card payment made on the landing
-- keeps no user and grants nothing; the moment she signs in with the payment email,
-- `claim_guest_payments` links it to her account and grants the enrollment by the same rule of a
-- signed-in purchase (next block range or whole program, started on `access_from` while ahead).
-- Idempotent per session id; never linked on an email mismatch.
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

-- Fixtures (as postgres): one published program that starts later, with a block and a whole
-- program offer, one period per block so each purchase covers exactly one block.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000701', ' ANA@Test.local '),
  ('00000000-0000-0000-0000-000000000702', 'otra@test.local'),
  ('00000000-0000-0000-0000-000000000703', 'late@test.local');
insert into public.programs (id, slug, title, duration_weeks, is_published, access_from, months_per_period, access_mode) values
  ('00000000-0000-0000-0000-00000000a701', 'guest-checkout-test', 'Invitado', 48, true,
   public.access_today() + 30, 1, 'progress');
insert into public.blocks (program_id, position, title)
select '00000000-0000-0000-0000-00000000a701', n, 'Bloque ' || n from generate_series(1, 6) as n;
insert into public.program_offers (id, program_id, title, periods, price_mxn, access_months) values
  ('00000000-0000-0000-0000-00000000e701', '00000000-0000-0000-0000-00000000a701', 'Un bloque', 1, 899, 12),
  ('00000000-0000-0000-0000-00000000e702', '00000000-0000-0000-0000-00000000a701', 'Completo', null, 5100, 12);
-- Her blocks 1-2 expired long ago: a guest purchase of this account continues at block 3.
insert into public.enrollments (user_id, program_id, status, starts_on, ends_on, source, block_from, block_to) values
  ('00000000-0000-0000-0000-000000000703', '00000000-0000-0000-0000-00000000a701', 'expired',
   public.access_today() - 400, public.access_today() - 30, 'manual', 1, 2);

-- Only the service role records guest checkouts; claiming needs a signed-in account.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000701", "role": "authenticated"}';
select throws_ok(
  $$select public.record_guest_checkout('cs_forged', 'ana@test.local', '00000000-0000-0000-0000-00000000e701', 899, true)$$,
  '42501', null, 'a student cannot record a guest checkout');
select is((select public.claim_guest_payments()), 0, 'claiming with no session uid claims nothing');
reset role;
set local role anon;
select throws_ok(
  $$select public.record_guest_checkout('cs_forged', 'ana@test.local', '00000000-0000-0000-0000-00000000e701', 899, true)$$,
  '42501', null, 'a visitor cannot record a guest checkout');
select throws_ok($$select public.claim_guest_payments()$$, '42501', null, 'a visitor cannot claim guest payments');
reset role;

-- T2: a paid guest checkout is recorded without a user, and nothing is granted.
set local role service_role;
select is((select status::text from public.record_guest_checkout('cs_block', '  ANA@Test.Local ', '00000000-0000-0000-0000-00000000e701', 899, true)),
  'paid', 'a paid guest checkout is recorded as paid');
select results_eq(
  $$select user_id, email, program_id, offer_id, offer_periods::int, access_months::int, amount_mxn, provider, status::text
    from public.payments where provider_session_id = 'cs_block'$$,
  $$values (null::uuid, 'ana@test.local', '00000000-0000-0000-0000-00000000a701'::uuid, '00000000-0000-0000-0000-00000000e701'::uuid,
           1, 12, 899::numeric(10, 2), 'stripe', 'paid')$$,
  'the guest payment keeps the trimmed and lowercased email and a copy of the offer, with no user');
select is((select enrollment_id from public.payments where provider_session_id = 'cs_block'), null,
  'a guest payment never grants on its own');
select is((select count(*)::int from public.enrollments where stripe_ref = 'cs_block'), 0,
  'a paid guest checkout creates no enrollment');
select is((select status::text from public.record_guest_checkout('cs_pending', 'ana@test.local', '00000000-0000-0000-0000-00000000e701', 899, false)),
  'pending', 'an unpaid guest checkout is pending');
-- A payment for another account's email: nobody else may claim it.
select public.record_guest_checkout('cs_other', 'otra@test.local', '00000000-0000-0000-0000-00000000e701', 899, true);
-- A pending payment for the late account: never claimed while pending.
select public.record_guest_checkout('cs_pending2', 'late@test.local', '00000000-0000-0000-0000-00000000e701', 899, false);

-- Idempotent per session id: a replay returns the recorded payment and adds nothing.
select is((select id from public.record_guest_checkout('cs_block', 'ana@test.local', '00000000-0000-0000-0000-00000000e701', 899, true)),
  (select id from public.payments where provider_session_id = 'cs_block'),
  'a replayed guest checkout returns the recorded payment');
select is((select count(*)::int from public.payments where provider_session_id = 'cs_block'), 1,
  'a replayed guest checkout records one payment');
select is((select status::text from public.record_guest_checkout('cs_full', 'ana@test.local', '00000000-0000-0000-0000-00000000e702', 5100, true)),
  'paid', 'a paid whole program guest checkout is recorded as paid');
select throws_ok(
  $$select public.record_guest_checkout('cs_bad', 'ana@test.local', '00000000-0000-0000-0000-00000000e699', 899, true)$$,
  'P0002', null, 'a guest checkout of an unknown offer is refused');
select is((select email from public.payments where provider_session_id = 'cs_noemail'), null,
  'a guest checkout without a usable email records no email');

-- T6: the claim now also links her pending guest payments (they only change hands; a confirmed
-- transfer or a paid card session grants later). Ana's two paid checkouts are granted. The claim
-- reads them in a deterministic order (created_at, id); every statement here shares one
-- transaction timestamp, so pin the block purchase first.
update public.payments set created_at = now() - interval '1 minute' where provider_session_id = 'cs_block';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000701", "role": "authenticated"}';
select is((select public.claim_guest_payments()), 3,
  'claiming with the payment email links her two paid guest payments and her pending one');
reset role;
select is((select status::text from public.payments where provider_session_id = 'cs_pending'), 'pending',
  'a linked pending guest payment stays pending, waiting to be paid or confirmed');
select is((select user_id from public.payments where provider_session_id = 'cs_pending'), '00000000-0000-0000-0000-000000000701'::uuid,
  'the linked pending guest payment belongs to her account now');
select is((select enrollment_id from public.payments where provider_session_id = 'cs_pending'), null,
  'a linked pending guest payment grants nothing');
-- The grant assertions read the enrollment (postgres may call access_today).
reset role;
select results_eq(
  $$select block_from::int, block_to::int, starts_on from public.enrollments
    where user_id = '00000000-0000-0000-0000-000000000701' order by block_from nulls last$$,
  $$values (1, 1, public.access_today() + 30), (2, 6, public.access_today() + 30)$$,
  'the block offer grants block 1 and the whole-program payment continues with the rest (2-6), both starting on access_from');
-- The program is sold by progress (S7): her purchases have no end date.
select is((select count(*)::int from public.enrollments where user_id = '00000000-0000-0000-0000-000000000701' and ends_on is not null), 0,
  'a purchase of a program sold by progress has no ends_on');
-- Claiming again: idempotent, nothing new.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000701", "role": "authenticated"}';
select is((select public.claim_guest_payments()), 0, 'claiming again creates nothing');
reset role;
select is((select count(*)::int from public.enrollments where user_id = '00000000-0000-0000-0000-000000000701'), 2,
  'claiming again grants nothing new');

-- Never on an email mismatch: Ana cannot claim the payment of otra@test.local.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000702", "role": "authenticated"}';
select is((select public.claim_guest_payments()), 1, 'the account with the matching email claims her payment');
reset role;
select results_eq(
  $$select p.status::text, p.user_id, p.enrollment_id is not null
    from public.payments p where p.provider_session_id = 'cs_other'$$,
  $$values ('paid', '00000000-0000-0000-0000-000000000702'::uuid, true)$$,
  'her payment is linked to her account');
select is((select count(*)::int from public.enrollments where user_id = '00000000-0000-0000-0000-000000000702'), 1,
  'her payment grants her own enrollment');
-- A payment that already has a user (a signed-in purchase) is never claimed.
set local role service_role;
insert into public.payments (user_id, program_id, offer_id, offer_periods, access_months, provider, provider_session_id, amount_mxn, status)
values ('00000000-0000-0000-0000-000000000702', '00000000-0000-0000-0000-00000000a701', '00000000-0000-0000-0000-00000000e701', 1, 12,
        'stripe', 'cs_user', 899, 'paid');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000702", "role": "authenticated"}';
select is((select public.claim_guest_payments()), 0, 'a payment that already has a user is never claimed');
reset role;
select is((select enrollment_id from public.payments where provider_session_id = 'cs_user'), null,
  'claiming does not grant a payment that already has a user');

-- A pending guest payment is never claimed, and a paid one continues where the account left off.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000703", "role": "authenticated"}';
select is((select public.claim_guest_payments()), 1, 'a pending guest payment only changes hands (it is linked, nothing is granted)');
reset role;
set local role service_role;
select public.record_guest_checkout('cs_late', 'late@test.local', '00000000-0000-0000-0000-00000000e701', 899, true);
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000703", "role": "authenticated"}';
select is((select public.claim_guest_payments()), 1, 'the paid payment of the late account is claimed');
reset role;
select results_eq(
  $$select block_from::int, block_to::int, status::text, starts_on from public.enrollments
    where user_id = '00000000-0000-0000-0000-000000000703' and stripe_ref = 'cs_late'$$,
  $$values (3, 3, 'active', public.access_today() + 30)$$,
  'her claim continues where her expired purchase left off, starting on access_from');

select lives_ok($$select public.claim_guest_payments()$$, 'the service role may claim too');

select * from finish();
rollback;
