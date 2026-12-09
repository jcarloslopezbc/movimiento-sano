-- "Mis programas" (odd/tasks/e18-membership.md T5, S5, S8): a member lists the programs of her current
-- memberships with her enrollment in each, continues one with select_program, and starting a program
-- also marks it as the one she chose, which is what Today shows.
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

-- Today in Mexico City, readable after switching to the student role.
create temp table test_day as select public.access_today() as d;
grant select on test_day to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000e2901', 'ana@mine.test'),
  ('00000000-0000-0000-0000-0000000e2902', 'bea@mine.test'),
  ('00000000-0000-0000-0000-0000000e2903', 'cai@mine.test'),
  ('00000000-0000-0000-0000-0000000e2904', 'dan@mine.test');

insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-0000000e29a1', 'mine-beta', 'Beta', 'core_sano', 8, true),
  ('00000000-0000-0000-0000-0000000e29a2', 'mine-alfa', 'Alfa', 'core_sano', 8, true),
  ('00000000-0000-0000-0000-0000000e29a3', 'mine-oculto', 'Oculto', 'core_sano', 8, false),
  ('00000000-0000-0000-0000-0000000e29a4', 'mine-fuera', 'Fuera del plan', 'core_sano', 8, true),
  ('00000000-0000-0000-0000-0000000e29a5', 'mine-comprado', 'Comprado', 'core_sano', 8, true);
insert into public.blocks (program_id, position, title)
  select p, g, 'Bloque ' || g
  from unnest(array['00000000-0000-0000-0000-0000000e29a1', '00000000-0000-0000-0000-0000000e29a2', '00000000-0000-0000-0000-0000000e29a3',
                    '00000000-0000-0000-0000-0000000e29a4', '00000000-0000-0000-0000-0000000e29a5']::uuid[]) p,
       generate_series(1, 2) g;
insert into public.membership_plans (id, title, is_active) values
  ('00000000-0000-0000-0000-0000000e29b1', 'Total', true),
  -- A plan off sale still serves the members who bought it.
  ('00000000-0000-0000-0000-0000000e29b2', 'Antiguo', false);
insert into public.membership_plan_programs (plan_id, program_id) values
  ('00000000-0000-0000-0000-0000000e29b1', '00000000-0000-0000-0000-0000000e29a1'),
  ('00000000-0000-0000-0000-0000000e29b1', '00000000-0000-0000-0000-0000000e29a2'),
  ('00000000-0000-0000-0000-0000000e29b1', '00000000-0000-0000-0000-0000000e29a3'),
  ('00000000-0000-0000-0000-0000000e29b1', '00000000-0000-0000-0000-0000000e29a5'),
  ('00000000-0000-0000-0000-0000000e29b2', '00000000-0000-0000-0000-0000000e29a2');

-- Ana: current membership. Bea: refunded. Cai: ended yesterday. Dan: current, on the plan off sale.
insert into public.memberships (id, user_id, plan_id, period, payment_type, status, starts_on, ends_on) values
  ('00000000-0000-0000-0000-0000000e29c1', '00000000-0000-0000-0000-0000000e2901', '00000000-0000-0000-0000-0000000e29b1', 'monthly', 'card',
   'active', (select d from test_day) - 3, (select d from test_day) + 27),
  ('00000000-0000-0000-0000-0000000e29c2', '00000000-0000-0000-0000-0000000e2902', '00000000-0000-0000-0000-0000000e29b1', 'monthly', 'card',
   'refunded', (select d from test_day) - 3, (select d from test_day) + 27),
  ('00000000-0000-0000-0000-0000000e29c3', '00000000-0000-0000-0000-0000000e2903', '00000000-0000-0000-0000-0000000e29b1', 'monthly', 'card',
   'active', (select d from test_day) - 40, (select d from test_day) - 1),
  ('00000000-0000-0000-0000-0000000e29c4', '00000000-0000-0000-0000-0000000e2904', '00000000-0000-0000-0000-0000000e29b2', 'monthly', 'card',
   'active', (select d from test_day) - 3, (select d from test_day) + 27);
-- Ana also bought "Comprado" on its own.
insert into public.enrollments (id, user_id, program_id, status, starts_on, source) values
  ('00000000-0000-0000-0000-0000000e29d5', '00000000-0000-0000-0000-0000000e2901', '00000000-0000-0000-0000-0000000e29a5', 'active', (select d from test_day) - 10, 'stripe');
-- An ended purchase of Ana's, and a purchase of Bea's.
insert into public.enrollments (id, user_id, program_id, status, starts_on, ends_on, source) values
  ('00000000-0000-0000-0000-0000000e29d6', '00000000-0000-0000-0000-0000000e2901', '00000000-0000-0000-0000-0000000e29a4', 'active', (select d from test_day) - 60, (select d from test_day) - 30, 'stripe'),
  ('00000000-0000-0000-0000-0000000e29d7', '00000000-0000-0000-0000-0000000e2902', '00000000-0000-0000-0000-0000000e29a4', 'active', (select d from test_day) - 5, null, 'stripe');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000e2901", "role": "authenticated"}';

select is(
  (select array_agg(p.program_title order by p.program_title) from public.my_membership_programs() p),
  array['Alfa', 'Beta', 'Comprado'],
  'she lists the published programs of her current plan, by title (not unpublished nor outside the plan)'
);
select is(
  (select p.plan_title || ' ' || p.membership_ends_on::text from public.my_membership_programs() p where p.program_title = 'Alfa'),
  'Total ' || ((select d from test_day) + 27)::text,
  'each program carries its plan title and the membership end date'
);
select is(
  (select count(*)::int from public.my_membership_programs() p where p.enrollment_id is not null and p.program_title in ('Alfa', 'Beta')),
  0, 'programs she has not started carry no enrollment'
);
select is(
  (select p.enrollment_id from public.my_membership_programs() p where p.program_title = 'Comprado'),
  '00000000-0000-0000-0000-0000000e29d5'::uuid,
  'a whole-program purchase shows as her enrollment of that program'
);

select is(
  (select row(e.program_id, e.source::text, e.starts_on, e.selected_at is not null)::text
     from public.start_membership_program('00000000-0000-0000-0000-0000000e29a1') e),
  row('00000000-0000-0000-0000-0000000e29a1'::uuid, 'membership', (select d from test_day), true)::text,
  'starting a program marks it as the one she chose'
);
select is(
  (select p.enrollment_id from public.my_membership_programs() p where p.program_title = 'Beta'),
  (select id from public.enrollments where user_id = '00000000-0000-0000-0000-0000000e2901' and program_id = '00000000-0000-0000-0000-0000000e29a1'),
  'the started program shows its enrollment'
);
select is(
  (select p.enrollment_starts_on from public.my_membership_programs() p where p.program_title = 'Beta'),
  (select d from test_day), 'and the day it started'
);
select is(
  (select count(*)::int from public.my_membership_programs() p where p.program_title = 'Alfa' and p.enrollment_id is null),
  1, 'the other program is still not started'
);

-- Continuing: select_program marks an enrollment of hers (a membership one or a purchase).
reset role;
update public.enrollments set selected_at = null where user_id = '00000000-0000-0000-0000-0000000e2901';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000e2901", "role": "authenticated"}';
select is(
  (select e.selected_at is not null from public.select_program((select p.enrollment_id from public.my_membership_programs() p where p.program_title = 'Beta')) e),
  true, 'continuing a membership program marks it as chosen'
);
select is(
  (select e.selected_at is not null from public.select_program('00000000-0000-0000-0000-0000000e29d5') e),
  true, 'continuing a purchased program marks it too'
);
select throws_ok(
  $$select public.select_program('00000000-0000-0000-0000-0000000e29d7')$$,
  'P0002', null, 'she cannot choose another student''s enrollment'
);
select throws_ok(
  $$select public.select_program('00000000-0000-0000-0000-0000000e29d6')$$,
  'P0002', null, 'she cannot choose an ended enrollment'
);
select throws_ok(
  $$select public.select_program('00000000-0000-0000-0000-0000000e29ff')$$,
  'P0002', null, 'an unknown enrollment is refused'
);

-- Starting a program she already runs continues it and marks it again.
reset role;
update public.enrollments set selected_at = null where user_id = '00000000-0000-0000-0000-0000000e2901';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000e2901", "role": "authenticated"}';
select is(
  (select e.selected_at is not null from public.start_membership_program('00000000-0000-0000-0000-0000000e29a1') e),
  true, 'continuing through start marks the existing enrollment'
);
select is(
  (select count(*)::int from public.enrollments where user_id = '00000000-0000-0000-0000-0000000e2901' and program_id = '00000000-0000-0000-0000-0000000e29a1'),
  1, 'and does not duplicate it'
);

-- Other students.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000e2902", "role": "authenticated"}';
select is((select count(*)::int from public.my_membership_programs()), 0, 'a refunded membership lists nothing');
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000e2903", "role": "authenticated"}';
select is((select count(*)::int from public.my_membership_programs()), 0, 'an ended membership lists nothing');
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000e2904", "role": "authenticated"}';
select is(
  (select array_agg(p.program_title) from public.my_membership_programs() p),
  array['Alfa'], 'a plan off sale still lists its programs, and only hers'
);

-- Signed out.
reset role;
set local role anon;
select throws_ok($$select public.my_membership_programs()$$, '42501', null, 'signed out cannot list');

select * from finish();
rollback;
