-- Guest transfer (odd/tasks/app-launch-sale.md T6, S6): a visitor on the landing asks to pay by
-- bank transfer before any account exists. `request_guest_transfer` (service role only) records
-- the pending payment under her email with a reference for the transfer concept; staff confirm it
-- and it is marked paid with no enrollment, because there is no account to grant yet; the moment
-- she creates the account with that email, `claim_guest_payments` links it (and her card
-- purchases) and grants the enrollment (block or whole program) by the same rule of every purchase.
begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

-- Fixtures (as postgres): one published program that starts later, sold by progress, with a block
-- and a whole-program offer; transfers enabled with the bank details.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000801', 'ana@test.local'),
  ('00000000-0000-0000-0000-000000000802', 'otra@test.local'),
  ('00000000-0000-0000-0000-0000000008c0', 'coach@test.local');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-0000000008c0';
insert into public.programs (id, slug, title, duration_weeks, is_published, access_from, months_per_period, access_mode) values
  ('00000000-0000-0000-0000-00000000a801', 'guest-transfer-test', 'Invitada', 48, true,
   public.access_today() + 30, 1, 'progress'),
  ('00000000-0000-0000-0000-00000000a802', 'guest-transfer-draft', 'Borrador', 48, false, null, 1, 'months');
insert into public.blocks (program_id, position, title)
select '00000000-0000-0000-0000-00000000a801', n, 'Bloque ' || n from generate_series(1, 12) as n;
insert into public.blocks (program_id, position, title)
select '00000000-0000-0000-0000-00000000a802', n, 'Bloque ' || n from generate_series(1, 2) as n;
insert into public.program_offers (id, program_id, title, periods, price_mxn, access_months, is_active) values
  ('00000000-0000-0000-0000-00000000f801', '00000000-0000-0000-0000-00000000a801', 'Un bloque', 1, 899, 12, true),
  ('00000000-0000-0000-0000-00000000f802', '00000000-0000-0000-0000-00000000a801', 'Completo', null, 5100, 12, true),
  ('00000000-0000-0000-0000-00000000f803', '00000000-0000-0000-0000-00000000a802', 'Borrador', 1, 899, 12, true),
  ('00000000-0000-0000-0000-00000000f804', '00000000-0000-0000-0000-00000000a801', 'Inactiva', 2, 899, 12, false);
update public.payment_settings set transfer_enabled = true, clabe = '012180001234567891', bank = 'BBVA', recipient = 'Movimiento Sano';

-- Only the service role requests a guest transfer.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000801", "role": "authenticated"}';
select throws_ok(
  $$select public.request_guest_transfer('00000000-0000-0000-0000-00000000f801', 'ana@test.local')$$,
  '42501', null, 'a signed-in account cannot request a guest transfer');
reset role;
set local role anon;
select throws_ok(
  $$select public.request_guest_transfer('00000000-0000-0000-0000-00000000f801', 'ana@test.local')$$,
  '42501', null, 'a visitor cannot request a guest transfer');
reset role;

set local role service_role;
select results_eq(
  $$select user_id is null, email, provider, status::text, amount_mxn, offer_periods::int, access_months::int
    from public.request_guest_transfer('00000000-0000-0000-0000-00000000f801', ' ANA@Test.Local ')$$,
  $$values (true, 'ana@test.local', 'transfer', 'pending', 899::numeric(10, 2), 1, 12)$$,
  'a guest transfer is a pending payment under the trimmed, lowercased email, priced at the offer');
select matches((select provider_session_id from public.payments where email = 'ana@test.local'),
  '^MS-[0-9A-F]{8}$', 'it carries a reference for the transfer concept');
select is_empty($$select 1 from public.enrollments$$, 'a pending guest transfer grants nothing');
select is(
  (select provider_session_id from public.request_guest_transfer('00000000-0000-0000-0000-00000000f801', 'ana@test.local')),
  (select provider_session_id from public.payments where email = 'ana@test.local'),
  'asking again for the same email and offer returns the same pending transfer');
select is((select count(*)::int from public.payments where provider = 'transfer'), 1,
  'asking again creates no second payment');
select is((select email from public.request_guest_transfer('00000000-0000-0000-0000-00000000f801', 'otra@test.local')),
  'otra@test.local', 'another email opens her own transfer');
select is((select count(*)::int from public.payments where provider = 'transfer'), 2,
  'one pending payment per email and offer, not per request');

select throws_ok(
  $$select public.request_guest_transfer('00000000-0000-0000-0000-00000000f804', 'ana@test.local')$$,
  'P0002', null, 'an inactive offer cannot be requested');
select throws_ok(
  $$select public.request_guest_transfer('00000000-0000-0000-0000-00000000f803', 'ana@test.local')$$,
  'P0002', null, 'an offer of an unpublished program cannot be requested');
select throws_ok(
  $$select public.request_guest_transfer('00000000-0000-0000-0000-00000000f801', '   ')$$,
  '22023', null, 'a guest transfer needs a non-empty email');
update public.payment_settings set transfer_enabled = false;
select throws_ok(
  $$select public.request_guest_transfer('00000000-0000-0000-0000-00000000f801', 'ana@test.local')$$,
  '55000', null, 'a guest transfer cannot be requested while transfers are disabled');
update public.payment_settings set transfer_enabled = true;

-- Ana's whole-program transfer stays pending for now.
select is((select status::text from public.request_guest_transfer('00000000-0000-0000-0000-00000000f802', 'ana@test.local')),
  'pending', 'her whole-program transfer is pending');
reset role;

-- Staff confirm the received guest transfer: paid, and never an enrollment (no account yet).
set local role anon;
select throws_ok(
  $$select public.confirm_transfer((select id from public.payments where email = 'ana@test.local' and offer_id = '00000000-0000-0000-0000-00000000f801'))$$,
  '42501', null, 'a visitor cannot confirm a transfer');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000801", "role": "authenticated"}';
select throws_ok(
  $$select public.confirm_transfer((select id from public.payments where email = 'ana@test.local' and offer_id = '00000000-0000-0000-0000-00000000f801'))$$,
  '42501', null, 'a student cannot confirm a transfer');
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000008c0", "role": "authenticated"}';
select results_eq(
  $$select status::text, user_id is null, enrollment_id is null
    from public.confirm_transfer((select id from public.payments where email = 'ana@test.local' and offer_id = '00000000-0000-0000-0000-00000000f801'))$$,
  $$values ('paid', true, true)$$,
  'staff confirm a guest transfer to paid, with no user and no enrollment');
select is((select count(*)::int from public.enrollments), 0, 'confirming a guest transfer grants nothing');
select results_eq(
  $$select status::text from public.confirm_transfer((select id from public.payments where email = 'ana@test.local' and offer_id = '00000000-0000-0000-0000-00000000f801'))$$,
  $$values ('paid')$$, 'confirming again changes nothing');
reset role;

-- Ana creates her account with the transfer email: her confirmed transfer is granted and her
-- pending one only changes hands, waiting for staff.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000801", "role": "authenticated"}';
select is((select public.claim_guest_payments()), 2, 'her claim links both of her transfer payments');
reset role;
select results_eq(
  $$select p.status::text, e.block_from::int, e.block_to::int, e.starts_on, e.ends_on is null
    from public.payments p join public.enrollments e on e.id = p.enrollment_id
    where p.email = 'ana@test.local' and p.offer_id = '00000000-0000-0000-0000-00000000f801' and p.user_id is not null$$,
  $$values ('paid', 1, 1, public.access_today() + 30, true)$$,
  'her confirmed transfer is granted: block 1, starting on access_from, with no end in a progress program');
select results_eq(
  $$select status::text, user_id, enrollment_id
    from public.payments where email = 'ana@test.local' and offer_id = '00000000-0000-0000-0000-00000000f802'$$,
  $$values ('pending', '00000000-0000-0000-0000-000000000801'::uuid, null::uuid)$$,
  'her pending transfer only changes hands: staff confirmation grants it later');
select is((select count(*)::int from public.enrollments where user_id = '00000000-0000-0000-0000-000000000801'), 1,
  'a pending transfer is never granted by the claim');

-- R4-001: after the claim linked her pending transfer, resubmitting the landing form reuses it.
set local role service_role;
select is(
  (select provider_session_id from public.request_guest_transfer('00000000-0000-0000-0000-00000000f802', 'ana@test.local')),
  (select provider_session_id from public.payments where email = 'ana@test.local' and offer_id = '00000000-0000-0000-0000-00000000f802'),
  'a claimed pending transfer is still reused: no second reference is created');
select is((select count(*)::int from public.payments where email = 'ana@test.local' and provider = 'transfer'),
  2, 'her two guest transfers stay two payments');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000008c0", "role": "authenticated"}';
select results_eq(
  $$select status::text, user_id, enrollment_id is not null
    from public.confirm_transfer((select id from public.payments where email = 'ana@test.local' and offer_id = '00000000-0000-0000-0000-00000000f802'))$$,
  $$values ('paid', '00000000-0000-0000-0000-000000000801'::uuid, true)$$,
  'after the claim, staff confirmation grants the whole program');
-- A separate read: the enrollment the confirm just created is not visible to a join inside the
-- same statement (statement snapshot).
select results_eq(
  $$select e.block_from::int, e.block_to::int
    from public.payments p join public.enrollments e on e.id = p.enrollment_id
    where p.email = 'ana@test.local' and p.offer_id = '00000000-0000-0000-0000-00000000f802' and p.user_id is not null$$,
  $$values (2, 12)$$,
  'her whole-program grant covers blocks 2-12');
reset role;

set local role service_role;
select is((select status::text from public.record_guest_checkout('gs_o1', 'otra@test.local', '00000000-0000-0000-0000-00000000f801', 899, true)),
  'paid', 'her paid card purchase is recorded without a user');
select is((select status::text from public.record_guest_checkout('gs_o2', 'otra@test.local', '00000000-0000-0000-0000-00000000f802', 5100, true)),
  'paid', 'her paid whole-program purchase is recorded without a user');
select is((select status::text from public.record_guest_checkout('gs_o3', 'otra@test.local', '00000000-0000-0000-0000-00000000f801', 899, false)),
  'pending', 'her unpaid card checkout stays pending');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000008c0", "role": "authenticated"}';
select is((select status::text from public.confirm_transfer((select id from public.payments where email = 'otra@test.local' and provider = 'transfer'))),
  'paid', 'staff confirm her guest transfer too');
reset role;

-- Every statement here shares one transaction timestamp, so pin the order the claim must follow
-- (in production each request is its own transaction).
update public.payments set created_at = now() - interval '3 minutes'
  where email = 'otra@test.local' and provider = 'transfer';
update public.payments set created_at = now() - interval '2 minutes' where provider_session_id = 'gs_o1';
update public.payments set created_at = now() - interval '1 minute' where provider_session_id = 'gs_o2';

-- Otra claims: her paid transfer and her paid card purchases are granted; her pending card
-- checkout is left unclaimed (R3-001).
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000802", "role": "authenticated"}';
select is((select public.claim_guest_payments()), 3, 'her claim links her three paid guest payments');
reset role;
select results_eq(
  $$select e.block_from::int, e.block_to::int, e.starts_on
    from public.enrollments e where e.user_id = '00000000-0000-0000-0000-000000000802' order by e.block_from nulls last$$,
  $$values (1, 1, public.access_today() + 30), (2, 2, public.access_today() + 30), (3, 12, public.access_today() + 30)$$,
  'her paid payments are granted in order: transfer block, card block, card whole program');
select results_eq(
  $$select status::text, user_id, enrollment_id from public.payments where provider_session_id = 'gs_o3'$$,
  $$values ('pending', null::uuid, null::uuid)$$,
  'her pending card checkout stays unclaimed: nothing is linked or granted before it is paid');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000802", "role": "authenticated"}';
select is((select public.claim_guest_payments()), 0, 'claiming again creates nothing');
reset role;
select is((select count(*)::int from public.enrollments where user_id = '00000000-0000-0000-0000-000000000802'), 3,
  'claiming again grants nothing new');

-- Never on an email mismatch: Ana cannot claim the payments of otra@test.local.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000801", "role": "authenticated"}';
select is((select public.claim_guest_payments()), 0, 'nothing of another email is ever claimed');
reset role;

set local role anon;
select throws_ok($$select public.claim_guest_payments()$$, '42501', null, 'a visitor cannot claim guest payments');
reset role;
select lives_ok($$select public.claim_guest_payments()$$, 'the service role may claim too');

-- R3-001: a delayed paid replay promotes the pending card row and the next claim links and
-- grants it (the dead end is closed).
set local role service_role;
select is((select status::text from public.record_guest_checkout('gs_o3', 'otra@test.local', '00000000-0000-0000-0000-00000000f801', 899, true)),
  'paid', 'a delayed paid replay promotes her pending card checkout to paid');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000802", "role": "authenticated"}';
select is((select public.claim_guest_payments()), 1, 'the delayed paid card checkout is claimed after the replay');
reset role;
select is((select user_id from public.payments where provider_session_id = 'gs_o3'), '00000000-0000-0000-0000-000000000802'::uuid,
  'the delayed payment now belongs to her account');

-- A userless pending transfer with no guest email (deleted account) is not a guest transfer:
-- confirming it must mark it unfulfilled through grant_payment, never paid without access.
insert into public.payments (user_id, email, program_id, offer_id, offer_periods, access_months, provider, provider_session_id, amount_mxn, status)
values (null, null, '00000000-0000-0000-0000-00000000a801', '00000000-0000-0000-0000-00000000f801',
        1, 12, 'transfer', 'MS-DEAD0001', 899, 'pending');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000008c0", "role": "authenticated"}';
select results_eq(
  $$select status::text from public.confirm_transfer((select id from public.payments where provider_session_id = 'MS-DEAD0001'))$$,
  $$values ('unfulfilled')$$,
  'confirming a userless transfer without a guest email marks it unfulfilled, not paid');
reset role;

select * from finish();
rollback;
