-- Membership subscriptions (odd/tasks/e18-membership.md T6, S4): each paid Stripe invoice of an
-- auto-renewing card subscription creates the membership (first invoice) or moves its end (renewals)
-- and extends or resumes her started programs; a replayed invoice grants nothing new; the auto-renew
-- switch only changes the flag. Only the server calls these functions.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- Today in Mexico City, readable after switching to the student role.
create temp table test_day as select public.access_today() as d;
grant select on test_day to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000e2901', 'ana@sub.test'),
  ('00000000-0000-0000-0000-0000000e2902', 'bea@sub.test');

insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-0000000e29a1', 'sub-uno', 'Uno', 'core_sano', 8, true),
  ('00000000-0000-0000-0000-0000000e29a2', 'sub-dos', 'Dos', 'core_sano', 8, true);
insert into public.blocks (program_id, position, title)
  select p, g, 'Bloque ' || g
  from unnest(array['00000000-0000-0000-0000-0000000e29a1', '00000000-0000-0000-0000-0000000e29a2']::uuid[]) p,
       generate_series(1, 2) g;
insert into public.membership_plans (id, title, is_active) values ('00000000-0000-0000-0000-0000000e29b1', 'Suscripción', true);
insert into public.membership_plan_programs (plan_id, program_id) values
  ('00000000-0000-0000-0000-0000000e29b1', '00000000-0000-0000-0000-0000000e29a1'),
  ('00000000-0000-0000-0000-0000000e29b1', '00000000-0000-0000-0000-0000000e29a2');
insert into public.membership_prices (id, plan_id, period, payment_type, price_mxn) values
  ('00000000-0000-0000-0000-0000000e29c1', '00000000-0000-0000-0000-0000000e29b1', 'monthly', 'card_recurring', 249),
  ('00000000-0000-0000-0000-0000000e29c2', '00000000-0000-0000-0000-0000000e29b1', 'monthly', 'card', 299),
  ('00000000-0000-0000-0000-0000000e29c3', '00000000-0000-0000-0000-0000000e29b1', 'monthly', 'transfer', 289);

-- First invoice: the membership is created from the price, from today until the paid period ends.
select is(
  (select row(p.status::text, p.provider, p.payment_type::text, p.amount_mxn, p.provider_ref)::text
     from public.record_subscription_invoice('in_ana_1', 'sub_ana', 'cus_ana', '00000000-0000-0000-0000-0000000e2901', '00000000-0000-0000-0000-0000000e29c1', 249, (select d from test_day) + 29) p),
  row('paid', 'stripe', 'card_recurring', 249.00, 'in_ana_1')::text,
  'the first invoice is recorded as a paid Stripe payment of the invoice id'
);
select is(
  (select row(m.plan_id, m.period::text, m.payment_type::text, m.status, m.starts_on, m.ends_on, m.auto_renew, m.stripe_subscription_id, m.stripe_customer_id)::text
     from public.membership_payments p join public.memberships m on m.id = p.membership_id where p.provider_ref = 'in_ana_1'),
  row('00000000-0000-0000-0000-0000000e29b1'::uuid, 'monthly', 'card_recurring', 'active', (select d from test_day), (select d from test_day) + 29, true, 'sub_ana', 'cus_ana')::text,
  'the first invoice creates an active auto-renewing membership until the end of the paid period'
);

-- A replay returns the same payment and grants nothing new.
select is(
  (select p.id from public.record_subscription_invoice('in_ana_1', 'sub_ana', 'cus_ana', '00000000-0000-0000-0000-0000000e2901', '00000000-0000-0000-0000-0000000e29c1', 249, (select d from test_day) + 59) p),
  (select id from public.membership_payments where provider_ref = 'in_ana_1'),
  'a replayed invoice returns the same payment'
);
select is(
  (select row((select count(*) from public.memberships where user_id = '00000000-0000-0000-0000-0000000e2901'), (select count(*) from public.membership_payments where user_id = '00000000-0000-0000-0000-0000000e2901'), (select ends_on from public.memberships where stripe_subscription_id = 'sub_ana'))::text),
  row(1::bigint, 1::bigint, (select d from test_day) + 29)::text,
  'a replayed invoice creates no membership or payment and does not move the end'
);

-- She starts a program with the membership.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000e2901", "role": "authenticated"}';
select lives_ok($$select public.start_membership_program('00000000-0000-0000-0000-0000000e29a1')$$, 'a subscriber starts a program of her plan');
reset role;

-- Renewal: the same membership moves its end and her started program follows.
select public.record_subscription_invoice('in_ana_2', 'sub_ana', 'cus_ana', '00000000-0000-0000-0000-0000000e2901', '00000000-0000-0000-0000-0000000e29c1', 249, (select d from test_day) + 59);
select is(
  (select row(count(*), max(ends_on))::text from public.memberships where user_id = '00000000-0000-0000-0000-0000000e2901'),
  row(1::bigint, (select d from test_day) + 59)::text,
  'a renewal moves the end of the same membership'
);
select is(
  (select membership_id from public.membership_payments where provider_ref = 'in_ana_2'),
  (select id from public.memberships where stripe_subscription_id = 'sub_ana'),
  'the renewal payment belongs to the subscription membership'
);
select is(
  (select row(starts_on, ends_on)::text from public.enrollments where user_id = '00000000-0000-0000-0000-0000000e2901' and program_id = '00000000-0000-0000-0000-0000000e29a1'),
  row((select d from test_day), (select d from test_day) + 59)::text,
  'a renewal extends her started program to the new end'
);

-- An invoice paid late (the period lapsed): the days without membership do not count (S6).
update public.memberships set starts_on = (select d from test_day) - 40, ends_on = (select d from test_day) - 3 where stripe_subscription_id = 'sub_ana';
update public.enrollments set starts_on = (select d from test_day) - 40, ends_on = (select d from test_day) - 3
  where user_id = '00000000-0000-0000-0000-0000000e2901' and program_id = '00000000-0000-0000-0000-0000000e29a1';
select public.record_subscription_invoice('in_ana_3', 'sub_ana', 'cus_ana', '00000000-0000-0000-0000-0000000e2901', '00000000-0000-0000-0000-0000000e29c1', 249, (select d from test_day) + 27);
select is(
  (select row(starts_on, ends_on)::text from public.enrollments where user_id = '00000000-0000-0000-0000-0000000e2901' and program_id = '00000000-0000-0000-0000-0000000e29a1'),
  row((select d from test_day) - 38, (select d from test_day) + 27)::text,
  'a late renewal resumes the program where she was: the 2 days without membership do not count'
);
select is(
  (select starts_on from public.memberships where stripe_subscription_id = 'sub_ana'),
  (select d from test_day),
  'the resumed stretch starts the day the late invoice was paid'
);

-- Renewal never shortens the end (an older invoice replayed out of order).
select public.record_subscription_invoice('in_ana_old', 'sub_ana', 'cus_ana', '00000000-0000-0000-0000-0000000e2901', '00000000-0000-0000-0000-0000000e29c1', 249, (select d from test_day) + 5);
select is((select ends_on from public.memberships where stripe_subscription_id = 'sub_ana'), (select d from test_day) + 27, 'an invoice for an earlier period never shortens the membership');

-- A refunded membership is active again when Stripe collects a new invoice.
update public.memberships set status = 'refunded' where stripe_subscription_id = 'sub_ana';
select public.record_subscription_invoice('in_ana_4', 'sub_ana', 'cus_ana', '00000000-0000-0000-0000-0000000e2901', '00000000-0000-0000-0000-0000000e29c1', 249, (select d from test_day) + 57);
select is((select status from public.memberships where stripe_subscription_id = 'sub_ana'), 'active', 'a paid invoice makes the membership active');

-- Only an auto-renewing card price, and always a buyer.
select throws_ok(
  $$select public.record_subscription_invoice('in_bea_x', 'sub_bea', 'cus_bea', '00000000-0000-0000-0000-0000000e2902', '00000000-0000-0000-0000-0000000e29c2', 299, current_date + 29)$$,
  'P0002', null, 'a prepaid card price is not a subscription price'
);
select throws_ok(
  $$select public.record_subscription_invoice('in_bea_x', 'sub_bea', 'cus_bea', '00000000-0000-0000-0000-0000000e2902', '00000000-0000-0000-0000-0000000e29c3', 289, current_date + 29)$$,
  'P0002', null, 'a transfer price is not a subscription price'
);
select throws_ok(
  $$select public.record_subscription_invoice('in_bea_x', 'sub_bea', 'cus_bea', '00000000-0000-0000-0000-0000000e2902', gen_random_uuid(), 249, current_date + 29)$$,
  'P0002', null, 'an unknown price is refused'
);
select throws_ok(
  $$select public.record_subscription_invoice('in_bea_x', 'sub_bea', 'cus_bea', null, '00000000-0000-0000-0000-0000000e29c1', 249, current_date + 29)$$,
  '22004', null, 'a subscription invoice needs its buyer'
);
select is(
  (select count(*)::int from public.membership_payments where provider_ref = 'in_bea_x') + (select count(*)::int from public.memberships where stripe_subscription_id = 'sub_bea'),
  0, 'a refused invoice leaves nothing behind'
);

-- Auto-renew switch: only the flag moves; access stays until the end date.
select is(
  (select row(ends_on, auto_renew)::text from public.memberships where stripe_subscription_id = 'sub_ana'),
  row((select d from test_day) + 57, true)::text,
  'the subscription auto-renews before it is switched off'
);
select public.set_subscription_auto_renew('sub_ana', false);
select is(
  (select row(ends_on, auto_renew, status)::text from public.memberships where stripe_subscription_id = 'sub_ana'),
  row((select d from test_day) + 57, false, 'active')::text,
  'switching auto-renew off keeps the membership and its end date'
);
select public.set_subscription_auto_renew('sub_ana', true);
select is((select auto_renew from public.memberships where stripe_subscription_id = 'sub_ana'), true, 'auto-renew can be switched back on');
select lives_ok($$select public.set_subscription_auto_renew('sub_unknown', false)$$, 'a subscription we do not know is ignored');

-- A subscription is still granted only through its invoices.
select lives_ok(
  $$select public.grant_membership_payment((select id from public.membership_payments where provider_ref = 'in_ana_1'))$$,
  'the prepaid grant leaves a paid subscription payment alone'
);

-- Students cannot call either function.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000e2902", "role": "authenticated"}';
select throws_ok(
  $$select public.record_subscription_invoice('in_bea_self', 'sub_bea', 'cus_bea', '00000000-0000-0000-0000-0000000e2902', '00000000-0000-0000-0000-0000000e29c1', 249, current_date + 29)$$,
  '42501', null, 'a student cannot record a subscription invoice'
);
select throws_ok($$select public.set_subscription_auto_renew('sub_ana', false)$$, '42501', null, 'a student cannot switch a subscription');

select * from finish();
rollback;
