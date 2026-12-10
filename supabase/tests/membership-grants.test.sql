-- Membership grants (odd/tasks/e18-membership.md T2, S3, S5, S6, S7): a paid prepaid card checkout or
-- a confirmed transfer grants a membership (extending the same plan when one is active); a member
-- starts a program of her plan as an enrollment that ends with her membership; renewing extends it,
-- and after a lapse the days without membership do not count. Per-program purchases are unchanged.
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

-- Today in Mexico City, readable after switching to the student role.
create temp table test_day as select public.access_today() as d;
grant select on test_day to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000e2801', 'ana@grant.test'),
  ('00000000-0000-0000-0000-0000000e2802', 'bea@grant.test'),
  ('00000000-0000-0000-0000-0000000e280c', 'coach@grant.test');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-0000000e280c';

insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-0000000e28a1', 'grant-uno', 'Uno', 'core_sano', 8, true),
  ('00000000-0000-0000-0000-0000000e28a2', 'grant-dos', 'Dos', 'core_sano', 8, true),
  ('00000000-0000-0000-0000-0000000e28a3', 'grant-fuera', 'Fuera del plan', 'core_sano', 8, true);
insert into public.blocks (program_id, position, title)
  select p, g, 'Bloque ' || g
  from unnest(array['00000000-0000-0000-0000-0000000e28a1', '00000000-0000-0000-0000-0000000e28a2', '00000000-0000-0000-0000-0000000e28a3']::uuid[]) p,
       generate_series(1, 2) g;
insert into public.membership_plans (id, title, is_active) values
  ('00000000-0000-0000-0000-0000000e28b1', 'Total', true),
  ('00000000-0000-0000-0000-0000000e28b2', 'Esencial', true);
insert into public.membership_plan_programs (plan_id, program_id) values
  ('00000000-0000-0000-0000-0000000e28b1', '00000000-0000-0000-0000-0000000e28a1'),
  ('00000000-0000-0000-0000-0000000e28b1', '00000000-0000-0000-0000-0000000e28a2'),
  ('00000000-0000-0000-0000-0000000e28b2', '00000000-0000-0000-0000-0000000e28a1');
insert into public.membership_prices (id, plan_id, period, payment_type, price_mxn) values
  ('00000000-0000-0000-0000-0000000e28c1', '00000000-0000-0000-0000-0000000e28b1', 'monthly', 'card', 499),
  ('00000000-0000-0000-0000-0000000e28c2', '00000000-0000-0000-0000-0000000e28b1', 'monthly', 'transfer', 449),
  ('00000000-0000-0000-0000-0000000e28c3', '00000000-0000-0000-0000-0000000e28b1', 'annual', 'card', 4990),
  ('00000000-0000-0000-0000-0000000e28c4', '00000000-0000-0000-0000-0000000e28b2', 'monthly', 'card', 299);

-- S3: a paid prepaid card checkout grants the membership from today (this session is the server).
select is(
  (select status::text from public.record_membership_checkout('cs_test_ana_1', '00000000-0000-0000-0000-0000000e2801', '00000000-0000-0000-0000-0000000e28c1', 499, true)),
  'paid', 'a paid card checkout is recorded as paid'
);
select is(
  (select row(m.starts_on, m.ends_on, m.period::text, m.payment_type::text)::text
     from public.membership_payments p join public.memberships m on m.id = p.membership_id
    where p.provider_ref = 'cs_test_ana_1'),
  row((select d from test_day), ((select d from test_day) + interval '1 month')::date - 1, 'monthly', 'card')::text,
  'the membership runs one month from today'
);
select is(
  (select status::text from public.record_membership_checkout('cs_test_ana_1', '00000000-0000-0000-0000-0000000e2801', '00000000-0000-0000-0000-0000000e28c1', 499, true)),
  'paid', 'a replayed checkout returns the same payment'
);
select is((select count(*)::int from public.memberships where user_id = '00000000-0000-0000-0000-0000000e2801'), 1, 'a replayed checkout grants nothing new');
select throws_ok(
  $$select public.record_membership_checkout('cs_test_ana_x', '00000000-0000-0000-0000-0000000e2801', '00000000-0000-0000-0000-0000000e28c2', 449, true)$$,
  'P0002', null, 'a card checkout needs a card price'
);
select is(
  (select status::text from public.record_membership_checkout('cs_test_ana_unpaid', '00000000-0000-0000-0000-0000000e2801', '00000000-0000-0000-0000-0000000e28c1', 499, false)),
  'pending', 'an unpaid checkout grants nothing yet'
);

-- S3: buying the same plan while it is active starts the day after it ends.
select public.record_membership_checkout('cs_test_ana_2', '00000000-0000-0000-0000-0000000e2801', '00000000-0000-0000-0000-0000000e28c3', 4990, true);
select is(
  (select row(m.starts_on, m.ends_on)::text from public.membership_payments p join public.memberships m on m.id = p.membership_id where p.provider_ref = 'cs_test_ana_2'),
  row(((select d from test_day) + interval '1 month')::date, ((select d from test_day) + interval '13 months')::date - 1)::text,
  'a second purchase of the plan extends it'
);

-- S5: she starts a program of her plan; it ends with her membership.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000e2801", "role": "authenticated"}';
select is(
  (select row(e.program_id, e.status::text, e.source::text, e.starts_on, e.ends_on, e.block_from, e.block_to)::text
     from public.start_membership_program('00000000-0000-0000-0000-0000000e28a1') e),
  row('00000000-0000-0000-0000-0000000e28a1'::uuid, 'active', 'membership', (select d from test_day), ((select d from test_day) + interval '13 months')::date - 1, null::smallint, null::smallint)::text,
  'starting a program of her plan enrolls her until her memberships end'
);
select is(
  (select e.id from public.start_membership_program('00000000-0000-0000-0000-0000000e28a1') e),
  (select id from public.enrollments where user_id = '00000000-0000-0000-0000-0000000e2801' and program_id = '00000000-0000-0000-0000-0000000e28a1'),
  'starting it again continues the same enrollment'
);
select is((select count(*)::int from public.enrollments where program_id = '00000000-0000-0000-0000-0000000e28a1'), 1, 'still one enrollment for that program');
select lives_ok($$select public.start_membership_program('00000000-0000-0000-0000-0000000e28a2')$$, 'she may start several programs of her plan');
select throws_ok($$select public.start_membership_program('00000000-0000-0000-0000-0000000e28a3')$$, 'P0002', null, 'a program outside her plan cannot be started');
select is(public.block_unlocked('00000000-0000-0000-0000-0000000e2801', (select id from public.blocks where program_id = '00000000-0000-0000-0000-0000000e28a1' and position = 1)), true, 'a started program opens its first block');

-- S7: a membership enrollment does not count as a purchase of the program.
reset role;
select is(public.next_block_for('00000000-0000-0000-0000-0000000e2801', '00000000-0000-0000-0000-0000000e28a1'), 1, 'the program can still be bought on its own');

-- Without a membership nothing can be started.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000e2802", "role": "authenticated"}';
select throws_ok($$select public.start_membership_program('00000000-0000-0000-0000-0000000e28a1')$$, 'P0002', null, 'without a membership a program cannot be started');
select throws_ok($$select public.record_membership_checkout('cs_test_bea_self', '00000000-0000-0000-0000-0000000e2802', '00000000-0000-0000-0000-0000000e28c1', 1, true)$$, '42501', null, 'a student cannot record a checkout');

-- S3: transfers: off, then on; a pending transfer per price; staff confirm or reject it.
reset role;
update public.payment_settings set transfer_enabled = false;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000e2802", "role": "authenticated"}';
select throws_ok($$select public.request_membership_transfer('00000000-0000-0000-0000-0000000e28c2')$$, '55000', null, 'transfers can be off');
reset role;
update public.payment_settings set transfer_enabled = true, clabe = '012345678901234567', bank = 'Banco', recipient = 'Movimiento Sano';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000e2802", "role": "authenticated"}';
select throws_ok($$select public.request_membership_transfer('00000000-0000-0000-0000-0000000e28c1')$$, 'P0002', null, 'a transfer needs a transfer price');
select is(
  (select row(t.status::text, t.provider, t.amount_mxn, t.payment_type::text, t.provider_ref like 'MS-%')::text from public.request_membership_transfer('00000000-0000-0000-0000-0000000e28c2') t),
  row('pending', 'transfer', 449.00, 'transfer', true)::text,
  'a transfer request leaves a pending payment with its reference and price'
);
select is(
  (select t.id from public.request_membership_transfer('00000000-0000-0000-0000-0000000e28c2') t),
  (select id from public.membership_payments where user_id = '00000000-0000-0000-0000-0000000e2802' and provider = 'transfer'),
  'asking again returns the same pending transfer'
);
select throws_ok(
  $$select public.confirm_membership_transfer((select id from public.membership_payments where provider = 'transfer' limit 1))$$,
  '42501', null, 'a student cannot confirm her transfer'
);
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000e280c", "role": "authenticated"}';
select is(
  (select status::text from public.confirm_membership_transfer((select id from public.membership_payments where provider = 'transfer' and user_id = '00000000-0000-0000-0000-0000000e2802'))),
  'paid', 'staff confirm a received transfer'
);
select is(
  (select row(m.starts_on, m.payment_type::text)::text from public.memberships m where m.user_id = '00000000-0000-0000-0000-0000000e2802'),
  row((select d from test_day), 'transfer')::text,
  'a confirmed transfer grants the membership'
);
select is(
  (select status::text from public.confirm_membership_transfer((select id from public.membership_payments where provider = 'transfer' and user_id = '00000000-0000-0000-0000-0000000e2802'))),
  'paid', 'confirming twice grants once'
);
select is((select count(*)::int from public.memberships where user_id = '00000000-0000-0000-0000-0000000e2802'), 1, 'still one membership after confirming twice');
reset role;
insert into public.membership_payments (id, user_id, plan_id, period, payment_type, provider, provider_ref, amount_mxn)
values ('00000000-0000-0000-0000-0000000e28d1', '00000000-0000-0000-0000-0000000e2802', '00000000-0000-0000-0000-0000000e28b1', 'monthly', 'transfer', 'transfer', 'MS-NEVERCAME', 449);
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000e280c", "role": "authenticated"}';
select is((select status::text from public.reject_membership_transfer('00000000-0000-0000-0000-0000000e28d1')), 'failed', 'staff reject a transfer that never arrived');

-- S6: after a lapse, renewing resumes her programs where she was: the days without membership do not count.
reset role;
insert into public.memberships (id, user_id, plan_id, period, payment_type, starts_on, ends_on) values
  ('00000000-0000-0000-0000-0000000e28e1', '00000000-0000-0000-0000-0000000e2802', '00000000-0000-0000-0000-0000000e28b2', 'monthly', 'card', (select d from test_day) - 100, (select d from test_day) - 71);
insert into public.enrollments (id, user_id, program_id, status, starts_on, ends_on, source, membership_id) values
  ('00000000-0000-0000-0000-0000000e28f1', '00000000-0000-0000-0000-0000000e2802', '00000000-0000-0000-0000-0000000e28a3', 'active', (select d from test_day) - 90, (select d from test_day) - 71, 'membership', '00000000-0000-0000-0000-0000000e28e1');
-- (a3 is not in Esencial: a program the admin removed from the plan is not extended)
insert into public.enrollments (id, user_id, program_id, status, starts_on, ends_on, source, membership_id) values
  ('00000000-0000-0000-0000-0000000e28f2', '00000000-0000-0000-0000-0000000e2802', '00000000-0000-0000-0000-0000000e28a1', 'active', (select d from test_day) - 90, (select d from test_day) - 71, 'membership', '00000000-0000-0000-0000-0000000e28e1');
select public.record_membership_checkout('cs_test_bea_renew', '00000000-0000-0000-0000-0000000e2802', '00000000-0000-0000-0000-0000000e28c4', 299, true);
select is(
  (select row(starts_on, ends_on)::text from public.enrollments where id = '00000000-0000-0000-0000-0000000e28f2'),
  row((select d from test_day) - 20, ((select d from test_day) + interval '1 month')::date - 1)::text,
  'after a 70-day lapse she resumes on day 21 of the program, until the new end'
);
select is(
  (select membership_id from public.enrollments where id = '00000000-0000-0000-0000-0000000e28f2'),
  (select membership_id from public.membership_payments where provider_ref = 'cs_test_bea_renew'),
  'the resumed program follows the new membership'
);
select is(
  (select row(starts_on, ends_on)::text from public.enrollments where id = '00000000-0000-0000-0000-0000000e28f1'),
  row((select d from test_day) - 90, (select d from test_day) - 71)::text,
  'a program no longer in her plan is not extended'
);

-- S5: when her membership ends, she loses the program.
update public.memberships set starts_on = (select d from test_day) - 40, ends_on = (select d from test_day) - 10
  where user_id = '00000000-0000-0000-0000-0000000e2801';
update public.enrollments set ends_on = (select d from test_day) - 10, starts_on = (select d from test_day) - 30
  where user_id = '00000000-0000-0000-0000-0000000e2801';
select is(public.block_unlocked('00000000-0000-0000-0000-0000000e2801', (select id from public.blocks where program_id = '00000000-0000-0000-0000-0000000e28a1' and position = 1)), false, 'an ended membership closes the program');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000e2801", "role": "authenticated"}';
select throws_ok($$select public.start_membership_program('00000000-0000-0000-0000-0000000e28a1')$$, 'P0002', null, 'an ended membership starts nothing');

-- A program she bought on her own is continued, not duplicated.
reset role;
insert into public.memberships (user_id, plan_id, period, payment_type, starts_on, ends_on) values
  ('00000000-0000-0000-0000-0000000e2801', '00000000-0000-0000-0000-0000000e28b1', 'monthly', 'card', (select d from test_day), (select d from test_day) + 29);
insert into public.enrollments (id, user_id, program_id, status, starts_on, ends_on, source) values
  ('00000000-0000-0000-0000-0000000e28f3', '00000000-0000-0000-0000-0000000e2801', '00000000-0000-0000-0000-0000000e28a2', 'active', (select d from test_day) - 5, null, 'manual');
delete from public.enrollments where user_id = '00000000-0000-0000-0000-0000000e2801' and program_id = '00000000-0000-0000-0000-0000000e28a2' and membership_id is not null;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000e2801", "role": "authenticated"}';
select is((select id from public.start_membership_program('00000000-0000-0000-0000-0000000e28a2')), '00000000-0000-0000-0000-0000000e28f3'::uuid, 'a program she bought is continued, not duplicated');

-- A partial purchase does not hide the membership: her plan opens the whole program.
reset role;
delete from public.enrollments where id = '00000000-0000-0000-0000-0000000e28f3';
insert into public.enrollments (user_id, program_id, status, starts_on, ends_on, source, block_from, block_to)
  values ('00000000-0000-0000-0000-0000000e2801', '00000000-0000-0000-0000-0000000e28a2', 'active', (select d from test_day), (select d from test_day) + 30, 'manual', 1, 1);
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000e2801", "role": "authenticated"}';
select is(
  (select row(source::text, block_from, block_to)::text from public.start_membership_program('00000000-0000-0000-0000-0000000e28a2')),
  row('membership', null::smallint, null::smallint)::text,
  'a member with a partial purchase still gets the whole program through her membership'
);

-- Server-only functions are not callable by students.
select throws_ok($$select public.grant_membership_payment(gen_random_uuid())$$, '42501', null, 'a student cannot grant a payment');
select throws_ok($$select public.apply_membership(gen_random_uuid())$$, '42501', null, 'a student cannot apply a membership');

select * from finish();
rollback;
