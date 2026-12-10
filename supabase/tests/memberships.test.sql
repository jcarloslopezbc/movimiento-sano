-- Memberships schema (odd/tasks/e18-membership.md T1, S1, S2, S5): plans with the programs the admin
-- picks, a price per period and payment type, memberships and their payments, and the enrollment
-- link a member's started program carries. Staff manage plans and prices; students read active
-- plans and prices and only their own memberships and payments; the server writes those.
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000e1801', 'ana@membership.test'),
  ('00000000-0000-0000-0000-0000000e1802', 'bea@membership.test'),
  ('00000000-0000-0000-0000-0000000e180c', 'coach@membership.test');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-0000000e180c';

insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-0000000e18a1', 'mem-uno', 'Uno', 'core_sano', 8, true),
  ('00000000-0000-0000-0000-0000000e18a2', 'mem-dos', 'Dos', 'core_sano', 8, true);

-- S1: plans and their programs.
insert into public.membership_plans (id, title, description, is_active) values
  ('00000000-0000-0000-0000-0000000e18b1', 'Total', 'Todos los programas', true),
  ('00000000-0000-0000-0000-0000000e18b2', 'Borrador', null, false);
select is((select is_active from public.membership_plans where title = 'Borrador'), false, 'a plan can be kept off sale');
select throws_ok($$insert into public.membership_plans (title) values ('   ')$$, '23514', null, 'a plan needs a title');
select is((select is_active from public.membership_plans where title = 'Total'), true, 'a plan on sale');
insert into public.membership_plan_programs (plan_id, program_id) values
  ('00000000-0000-0000-0000-0000000e18b1', '00000000-0000-0000-0000-0000000e18a1'),
  ('00000000-0000-0000-0000-0000000e18b1', '00000000-0000-0000-0000-0000000e18a2'),
  ('00000000-0000-0000-0000-0000000e18b2', '00000000-0000-0000-0000-0000000e18a1');
select throws_ok(
  $$insert into public.membership_plan_programs (plan_id, program_id) values ('00000000-0000-0000-0000-0000000e18b1', '00000000-0000-0000-0000-0000000e18a1')$$,
  '23505', null, 'a program is in a plan once'
);

-- S2: one price per period and payment type, at least the Stripe minimum.
insert into public.membership_prices (plan_id, period, payment_type, price_mxn) values
  ('00000000-0000-0000-0000-0000000e18b1', 'monthly', 'card', 499),
  ('00000000-0000-0000-0000-0000000e18b1', 'monthly', 'transfer', 449),
  ('00000000-0000-0000-0000-0000000e18b1', 'monthly', 'card_recurring', 399),
  ('00000000-0000-0000-0000-0000000e18b1', 'annual', 'card', 4990),
  ('00000000-0000-0000-0000-0000000e18b2', 'monthly', 'card', 299);
update public.membership_prices set is_active = false where period = 'annual';
select throws_ok(
  $$insert into public.membership_prices (plan_id, period, payment_type, price_mxn) values ('00000000-0000-0000-0000-0000000e18b1', 'monthly', 'card', 1)$$,
  '23514', null, 'a price under 10 MXN is refused'
);
select throws_ok(
  $$insert into public.membership_prices (plan_id, period, payment_type, price_mxn) values ('00000000-0000-0000-0000-0000000e18b1', 'monthly', 'card', 500)$$,
  '23505', null, 'one price per plan, period and payment type'
);
select is(public.membership_period_months('monthly'), 1, 'monthly is 1 month');
select is(public.membership_period_months('bimonthly'), 2, 'bimonthly is 2 months');
select is(public.membership_period_months('annual'), 12, 'annual is 12 months');

-- Memberships and their payments, written by the server (this session is the owner role).
insert into public.memberships (id, user_id, plan_id, period, payment_type, starts_on, ends_on) values
  ('00000000-0000-0000-0000-0000000e18c1', '00000000-0000-0000-0000-0000000e1801', '00000000-0000-0000-0000-0000000e18b1', 'monthly', 'card', '2026-12-01', '2026-12-31');
select throws_ok(
  $$insert into public.memberships (user_id, plan_id, period, payment_type, starts_on, ends_on)
    values ('00000000-0000-0000-0000-0000000e1801', '00000000-0000-0000-0000-0000000e18b1', 'monthly', 'card', '2026-12-31', '2026-12-01')$$,
  '23514', null, 'a membership cannot end before it starts'
);
select throws_ok(
  $$insert into public.memberships (user_id, plan_id, period, payment_type, starts_on, ends_on)
    values ('00000000-0000-0000-0000-0000000e1801', '00000000-0000-0000-0000-0000000e18b1', 'monthly', 'card_recurring', '2026-12-01', '2026-12-31')$$,
  '23514', null, 'a subscription needs its Stripe subscription'
);
select throws_ok(
  $$insert into public.memberships (user_id, plan_id, period, payment_type, starts_on, ends_on, auto_renew)
    values ('00000000-0000-0000-0000-0000000e1801', '00000000-0000-0000-0000-0000000e18b1', 'monthly', 'card', '2026-12-01', '2026-12-31', true)$$,
  '23514', null, 'only a subscription renews by itself'
);
insert into public.memberships (user_id, plan_id, period, payment_type, starts_on, ends_on, auto_renew, stripe_subscription_id, stripe_customer_id) values
  ('00000000-0000-0000-0000-0000000e1802', '00000000-0000-0000-0000-0000000e18b1', 'monthly', 'card_recurring', '2026-12-01', '2026-12-31', true, 'sub_test_bea', 'cus_test_bea');
select is((select auto_renew from public.memberships where stripe_subscription_id = 'sub_test_bea'), true, 'a subscription renews by itself');

insert into public.membership_payments (user_id, plan_id, period, payment_type, provider, provider_ref, amount_mxn, status, membership_id) values
  ('00000000-0000-0000-0000-0000000e1801', '00000000-0000-0000-0000-0000000e18b1', 'monthly', 'card', 'stripe', 'cs_test_ana_m1', 499, 'paid', '00000000-0000-0000-0000-0000000e18c1'),
  ('00000000-0000-0000-0000-0000000e1802', '00000000-0000-0000-0000-0000000e18b1', 'monthly', 'card_recurring', 'stripe', 'in_test_bea_1', 399, 'paid', null);
select throws_ok(
  $$insert into public.membership_payments (user_id, plan_id, period, payment_type, provider, provider_ref, amount_mxn)
    values ('00000000-0000-0000-0000-0000000e1801', '00000000-0000-0000-0000-0000000e18b1', 'monthly', 'card', 'stripe', 'cs_test_ana_m1', 499)$$,
  '23505', null, 'a replayed checkout or invoice records nothing new'
);
select throws_ok(
  $$insert into public.membership_payments (user_id, plan_id, period, payment_type, provider, provider_ref, amount_mxn)
    values ('00000000-0000-0000-0000-0000000e1801', '00000000-0000-0000-0000-0000000e18b1', 'monthly', 'card', 'paypal', 'pp_1', 499)$$,
  '23514', null, 'only Stripe and transfers pay a membership'
);
select is((select status::text from public.membership_payments where provider_ref = 'cs_test_ana_m1'), 'paid', 'a payment reuses the payment statuses');

-- S5: a member's started program is an enrollment linked to her membership.
insert into public.enrollments (user_id, program_id, status, starts_on, ends_on, source, membership_id) values
  ('00000000-0000-0000-0000-0000000e1801', '00000000-0000-0000-0000-0000000e18a1', 'active', '2026-12-01', '2026-12-31', 'membership', '00000000-0000-0000-0000-0000000e18c1');
select is((select membership_id from public.enrollments where user_id = '00000000-0000-0000-0000-0000000e1801'), '00000000-0000-0000-0000-0000000e18c1'::uuid, 'an enrollment can belong to a membership');

-- Students: active plans, their programs and active prices; only their own memberships and payments.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000e1801", "role": "authenticated"}';
select is((select count(*)::int from public.membership_plans where id in ('00000000-0000-0000-0000-0000000e18b1', '00000000-0000-0000-0000-0000000e18b2')), 1, 'a student sees only the plans on sale');
select is((select count(*)::int from public.membership_plan_programs where plan_id in ('00000000-0000-0000-0000-0000000e18b1', '00000000-0000-0000-0000-0000000e18b2')), 2, 'a student sees the programs of the plans on sale');
select is((select count(*)::int from public.membership_prices where plan_id in ('00000000-0000-0000-0000-0000000e18b1', '00000000-0000-0000-0000-0000000e18b2')), 3, 'a student sees only the active prices of plans on sale');
select is((select count(*)::int from public.memberships where user_id in ('00000000-0000-0000-0000-0000000e1801', '00000000-0000-0000-0000-0000000e1802')), 1, 'a student sees only her memberships');
select is((select count(*)::int from public.membership_payments where user_id in ('00000000-0000-0000-0000-0000000e1801', '00000000-0000-0000-0000-0000000e1802')), 1, 'a student sees only her membership payments');
select throws_ok($$insert into public.membership_plans (title) values ('Mío')$$, '42501', null, 'a student cannot create a plan');
select throws_ok(
  $$insert into public.memberships (user_id, plan_id, period, payment_type, starts_on, ends_on)
    values ('00000000-0000-0000-0000-0000000e1801', '00000000-0000-0000-0000-0000000e18b1', 'annual', 'card', '2026-12-01', '2027-11-30')$$,
  '42501', null, 'a student cannot grant herself a membership'
);
select throws_ok(
  $$insert into public.membership_payments (user_id, plan_id, period, payment_type, provider, provider_ref, amount_mxn)
    values ('00000000-0000-0000-0000-0000000e1801', '00000000-0000-0000-0000-0000000e18b1', 'monthly', 'card', 'transfer', 'MS-FAKE', 1)$$,
  '42501', null, 'a student cannot record a payment'
);

-- Staff: manage plans, programs and prices; read every membership and payment.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000e180c", "role": "authenticated"}';
select is((select count(*)::int from public.membership_plans where id in ('00000000-0000-0000-0000-0000000e18b1', '00000000-0000-0000-0000-0000000e18b2')), 2, 'staff see every plan');
select is((select count(*)::int from public.membership_prices where plan_id in ('00000000-0000-0000-0000-0000000e18b1', '00000000-0000-0000-0000-0000000e18b2')), 5, 'staff see every price');
select lives_ok(
  $$update public.membership_prices set price_mxn = 459 where payment_type = 'transfer' and plan_id = '00000000-0000-0000-0000-0000000e18b1'$$,
  'staff change a price'
);
select lives_ok(
  $$delete from public.membership_plan_programs where plan_id = '00000000-0000-0000-0000-0000000e18b2'$$,
  'staff change the programs of a plan'
);
select is((select count(*)::int from public.memberships where user_id in ('00000000-0000-0000-0000-0000000e1801', '00000000-0000-0000-0000-0000000e1802')), 2, 'staff read every membership');
select is((select count(*)::int from public.membership_payments where user_id in ('00000000-0000-0000-0000-0000000e1801', '00000000-0000-0000-0000-0000000e1802')), 2, 'staff read every membership payment');

reset role;
set local role anon;
select throws_ok($$select count(*) from public.membership_plans$$, '42501', null, 'anonymous visitors cannot read plans');

select * from finish();
rollback;
