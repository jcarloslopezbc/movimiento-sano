-- The coach dashboard reads every student's position in one call (odd/tasks/e21-week-by-completion.md
-- S2): the same rule as program_position, staff only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000002201', 'batch-a@test.local'),
  ('00000000-0000-0000-0000-000000002202', 'batch-b@test.local'),
  ('00000000-0000-0000-0000-0000000022c0', 'batch-coach@test.local');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-0000000022c0';
insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-00000000a221', 'positions-batch', 'Lote', 'annual_guide', 8, true);
insert into public.blocks (program_id, position, title) values
  ('00000000-0000-0000-0000-00000000a221', 1, 'Uno'), ('00000000-0000-0000-0000-00000000a221', 2, 'Dos');
insert into public.enrollments (id, user_id, program_id, status, starts_on, source) values
  ('00000000-0000-0000-0000-00000000e221', '00000000-0000-0000-0000-000000002201', '00000000-0000-0000-0000-00000000a221', 'active', public.access_today(), 'manual'),
  ('00000000-0000-0000-0000-00000000e222', '00000000-0000-0000-0000-000000002202', '00000000-0000-0000-0000-00000000a221', 'active', public.access_today(), 'manual');
insert into public.program_positions (user_id, program_id, block_position, week) values
  ('00000000-0000-0000-0000-000000002201', '00000000-0000-0000-0000-00000000a221', 2, 3);

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000022c0", "role": "authenticated"}';
select results_eq(
  $$select user_id, block_position, week, enrollment_id from public.program_positions_of(
      array['00000000-0000-0000-0000-000000002201', '00000000-0000-0000-0000-000000002202']::uuid[],
      array['00000000-0000-0000-0000-00000000a221', '00000000-0000-0000-0000-00000000a221']::uuid[])
    order by user_id$$,
  $$values ('00000000-0000-0000-0000-000000002201'::uuid, 2, 3, '00000000-0000-0000-0000-00000000e221'::uuid),
           ('00000000-0000-0000-0000-000000002202'::uuid, 1, 1, '00000000-0000-0000-0000-00000000e222'::uuid)$$,
  'staff get each student''s position and the enrollment holding it, in one call');
select throws_ok(
  $$select * from public.program_positions_of(array['00000000-0000-0000-0000-000000002201']::uuid[], '{}'::uuid[])$$,
  '22023', null, 'students and programs come in pairs');

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000002201", "role": "authenticated"}';
select throws_ok(
  $$select * from public.program_positions_of(array['00000000-0000-0000-0000-000000002202']::uuid[], array['00000000-0000-0000-0000-00000000a221']::uuid[])$$,
  '42501', null, 'a student cannot read positions in bulk');
reset role;
select is(has_function_privilege('anon', 'public.program_positions_of(uuid[], uuid[])', 'execute'), false, 'anon cannot call it');

-- Review R3-003: a program without blocks still places her on block 1, week 1, so Today says her
-- routine is being prepared instead of "not started".
insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-00000000a222', 'positions-empty', 'Vacío', 'annual_guide', 4, true);
insert into public.enrollments (user_id, program_id, status, starts_on, source) values
  ('00000000-0000-0000-0000-000000002202', '00000000-0000-0000-0000-00000000a222', 'active', public.access_today(), 'manual');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000002202", "role": "authenticated"}';
select results_eq(
  $$select block_position, week from public.program_position('00000000-0000-0000-0000-000000002202', '00000000-0000-0000-0000-00000000a222')$$,
  $$values (1, 1)$$,
  'a program without blocks gives block 1, week 1');

select * from finish();
rollback;
