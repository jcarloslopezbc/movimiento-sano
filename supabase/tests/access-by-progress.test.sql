-- Access by progress (odd/tasks/e27-strength-launch.md S7): a program sold "por avance" gives no
-- expiry; the student logs until she completes the last week she bought through the "next week"
-- step, and from then on the program is read-only for her; buying the next block reopens logging
-- from its first week; no repeating a finished block. Programs sold by months behave as before.
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000a501', 'one-block@test.local'),
  ('00000000-0000-0000-0000-00000000a502', 'whole@test.local'),
  ('00000000-0000-0000-0000-00000000a503', 'months@test.local'),
  ('00000000-0000-0000-0000-00000000a5c0', 'coach@test.local');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-00000000a5c0';

-- A program sold by progress and a twin sold by months, two blocks of four weeks each.
insert into public.programs (id, slug, title, duration_weeks, is_published, months_per_period, weeks_per_block, access_mode) values
  ('00000000-0000-0000-0000-00000000aa51', 'progress-p', 'Por avance', 8, true, 1, 4, 'progress'),
  ('00000000-0000-0000-0000-00000000aa52', 'months-p', 'Por meses', 8, true, 1, 4, 'months');
insert into public.blocks (id, program_id, position, title) values
  ('00000000-0000-0000-0000-00000000b511', '00000000-0000-0000-0000-00000000aa51', 1, 'P1'),
  ('00000000-0000-0000-0000-00000000b512', '00000000-0000-0000-0000-00000000aa51', 2, 'P2'),
  ('00000000-0000-0000-0000-00000000b521', '00000000-0000-0000-0000-00000000aa52', 1, 'M1'),
  ('00000000-0000-0000-0000-00000000b522', '00000000-0000-0000-0000-00000000aa52', 2, 'M2');
insert into public.workout_templates (id, program_id, environment, level, title, cover_weeks) values
  ('00000000-0000-0000-0000-00000000c511', '00000000-0000-0000-0000-00000000aa51', 'gym', 'basic', 'R1', 4),
  ('00000000-0000-0000-0000-00000000c512', '00000000-0000-0000-0000-00000000aa51', 'gym', 'basic', 'R2', 4),
  ('00000000-0000-0000-0000-00000000c521', '00000000-0000-0000-0000-00000000aa52', 'gym', 'basic', 'R1', 4);
insert into public.block_templates (block_id, workout_template_id, week_offset) values
  ('00000000-0000-0000-0000-00000000b511', '00000000-0000-0000-0000-00000000c511', 0),
  ('00000000-0000-0000-0000-00000000b512', '00000000-0000-0000-0000-00000000c512', 0),
  ('00000000-0000-0000-0000-00000000b521', '00000000-0000-0000-0000-00000000c521', 0);
insert into public.workout_days (id, workout_template_id, week_from, week_to, day_index, title) values
  ('00000000-0000-0000-0000-00000000e511', '00000000-0000-0000-0000-00000000c511', 1, 4, 1, 'P1 día 1'),
  ('00000000-0000-0000-0000-00000000e512', '00000000-0000-0000-0000-00000000c512', 1, 4, 1, 'P2 día 1'),
  ('00000000-0000-0000-0000-00000000e521', '00000000-0000-0000-0000-00000000c521', 1, 4, 1, 'M1 día 1');
insert into public.exercises (id, name) values ('00000000-0000-0000-0000-00000000f511', 'Access squat');
insert into public.day_exercises (id, workout_day_id, position, exercise_id, sets_scheme) values
  ('00000000-0000-0000-0000-000000001511', '00000000-0000-0000-0000-00000000e511', 1, '00000000-0000-0000-0000-00000000f511', '[{"reps": 10, "count": 3}]'),
  ('00000000-0000-0000-0000-000000001512', '00000000-0000-0000-0000-00000000e512', 1, '00000000-0000-0000-0000-00000000f511', '[{"reps": 10, "count": 3}]'),
  ('00000000-0000-0000-0000-000000001521', '00000000-0000-0000-0000-00000000e521', 1, '00000000-0000-0000-0000-00000000f511', '[{"reps": 10, "count": 3}]');
insert into public.program_offers (id, program_id, title, periods, price_mxn, access_months) values
  ('00000000-0000-0000-0000-00000000ee51', '00000000-0000-0000-0000-00000000aa51', 'Un bloque', 1, 998, 2),
  ('00000000-0000-0000-0000-00000000ee52', '00000000-0000-0000-0000-00000000aa51', 'Todo', null, 5400, 12),
  ('00000000-0000-0000-0000-00000000ee53', '00000000-0000-0000-0000-00000000aa52', 'Un bloque', 1, 998, 2);

-- Purchases: one block by progress, the whole program by progress, one block by months.
set local role service_role;
select public.record_checkout('cs_ap_1', '00000000-0000-0000-0000-00000000a501', '00000000-0000-0000-0000-00000000ee51', 998, true);
select public.record_checkout('cs_ap_2', '00000000-0000-0000-0000-00000000a502', '00000000-0000-0000-0000-00000000ee52', 5400, true);
select public.record_checkout('cs_ap_3', '00000000-0000-0000-0000-00000000a503', '00000000-0000-0000-0000-00000000ee53', 998, true);
reset role;

select is((select ends_on from public.enrollments where user_id = '00000000-0000-0000-0000-00000000a501'), null::date,
  'a purchase of a progress program has no expiry');
select is((select ends_on from public.enrollments where user_id = '00000000-0000-0000-0000-00000000a502'), null::date,
  'the whole program by progress has no expiry either');
select isnt((select ends_on from public.enrollments where user_id = '00000000-0000-0000-0000-00000000a503'), null::date,
  'a purchase of a program sold by months keeps its end date');

-- Students cannot call access_today(): the habit day is computed before switching role.
create temp table test_days as select public.week_start(public.access_today()) as monday;
grant select on test_days to authenticated;

-- She trains and logs through weeks 1-4 of block 1.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000a501", "role": "authenticated"}';
select lives_ok(
  $$insert into public.workout_sessions (id, user_id, enrollment_id, workout_day_id, block_position, week, day_index, client_id)
    select '00000000-0000-0000-0000-000000005501', user_id, id, '00000000-0000-0000-0000-00000000e511', 1, 1, 1, '00000000-0000-0000-0000-00000000c501'
    from public.enrollments where user_id = '00000000-0000-0000-0000-00000000a501'$$,
  'she opens a session while logging is open');
select lives_ok(
  $$insert into public.set_logs (id, session_id, day_exercise_id, set_index, weight_kg, reps, client_id)
    values ('00000000-0000-0000-0000-000000006501', '00000000-0000-0000-0000-000000005501', '00000000-0000-0000-0000-000000001511', 1, 40, 10, '00000000-0000-0000-0000-00000000d501')$$,
  'and logs a set');
select lives_ok(
  $$insert into public.habit_checks (user_id, habit_id, day)
    select '00000000-0000-0000-0000-00000000a501', id, (select monday from test_days) from public.habits where position = 1$$,
  'and checks a habit');
select results_eq(
  $$select block_position, week, moved from public.advance_week('00000000-0000-0000-0000-00000000aa51', 1, 1, '{}', null)$$,
  $$values (1, 2, true)$$, 'the next-week step moves her to week 2');
select results_eq(
  $$select block_position, week, moved from public.advance_week('00000000-0000-0000-0000-00000000aa51', 1, 2, '{}', null)$$,
  $$values (1, 3, true)$$, 'and to week 3');
select results_eq(
  $$select block_position, week, moved from public.advance_week('00000000-0000-0000-0000-00000000aa51', 1, 3, '{}', null)$$,
  $$values (1, 4, true)$$, 'and to week 4');
reset role;
select is((select finished_on from public.enrollments where user_id = '00000000-0000-0000-0000-00000000a501'), null::date,
  'before the last week of what she bought is completed nothing is finished');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000a501", "role": "authenticated"}';
select lives_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    select user_id, id, 'month', 1, 4, 5, true, false from public.enrollments where user_id = '00000000-0000-0000-0000-00000000a501'$$,
  'she can still check in during her last week');

-- Completing the last week of the purchased range finishes the enrollment.
select results_eq(
  $$select block_position, week, moved from public.advance_week('00000000-0000-0000-0000-00000000aa51', 1, 4, '{}', null)$$,
  $$values (1, 4, false)$$, 'there is nowhere to go after the last bought week: she stays');
reset role;
select is((select finished_on from public.enrollments where user_id = '00000000-0000-0000-0000-00000000a501'), public.access_today(),
  'and the database records the day she finished');

-- Read-only from now on: nothing new, nothing edited, for this program.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000a501", "role": "authenticated"}';
select throws_ok(
  $$insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, client_id)
    select user_id, id, '00000000-0000-0000-0000-00000000e511', 1, 4, 1, '00000000-0000-0000-0000-00000000c502'
    from public.enrollments where user_id = '00000000-0000-0000-0000-00000000a501'$$,
  '42501', null, 'she cannot open a session in a finished program');
select throws_ok(
  $$insert into public.set_logs (session_id, day_exercise_id, set_index, weight_kg, reps, client_id)
    values ('00000000-0000-0000-0000-000000005501', '00000000-0000-0000-0000-000000001511', 2, 40, 10, '00000000-0000-0000-0000-00000000d502')$$,
  '42501', null, 'nor log a set in a session she already has');
select results_eq(
  $$with u as (update public.set_logs set weight_kg = 99 returning 1) select count(*)::int from u$$,
  $$values (0)$$, 'nor change a set she logged');
select results_eq(
  $$with u as (update public.workout_sessions set feeling = 'otra vez', completed_at = now() returning 1) select count(*)::int from u$$,
  $$values (0)$$, 'nor change a session or write its diary');
select throws_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    select user_id, id, 'week', 1, 4, 5, true, false from public.enrollments where user_id = '00000000-0000-0000-0000-00000000a501'$$,
  '42501', null, 'nor write a check-in');
select throws_ok(
  $$insert into public.habit_checks (user_id, habit_id, day)
    select '00000000-0000-0000-0000-00000000a501', id, (select monday from test_days) from public.habits where position = 2$$,
  '42501', null, 'nor check a habit when finished programs are all she has');
select results_eq(
  $$with d as (delete from public.habit_checks returning 1) select count(*)::int from d$$,
  $$values (0)$$, 'nor uncheck one');
-- Reads are unchanged.
select is((select count(*)::int from public.workout_sessions), 1, 'she still reads her session');
select is((select count(*)::int from public.set_logs), 1, 'and her sets');
select is((select count(*)::int from public.day_exercises), 1, 'and the routine of her block');
select results_eq(
  $$select block_position, week from public.program_position('00000000-0000-0000-0000-00000000a501', '00000000-0000-0000-0000-00000000aa51')$$,
  $$values (1, 4)$$, 'her position stays on the last week she finished');
select results_eq(
  $$with u as (update public.enrollments set finished_on = null returning 1) select count(*)::int from u$$,
  $$values (0)$$, 'a student cannot reopen her own enrollment');
reset role;

-- Buying the next block reopens logging from its first week; the finished block stays closed.
set local role service_role;
select public.record_checkout('cs_ap_4', '00000000-0000-0000-0000-00000000a501', '00000000-0000-0000-0000-00000000ee51', 998, true);
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000a501", "role": "authenticated"}';
select results_eq(
  $$select block_position, week from public.program_position('00000000-0000-0000-0000-00000000a501', '00000000-0000-0000-0000-00000000aa51')$$,
  $$values (2, 1)$$, 'the new block starts at its first week');
select lives_ok(
  $$insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, client_id)
    select user_id, id, '00000000-0000-0000-0000-00000000e512', 2, 1, 1, '00000000-0000-0000-0000-00000000c503'
    from public.enrollments where user_id = '00000000-0000-0000-0000-00000000a501' and block_from = 2$$,
  'she logs again in the new block');
select throws_ok(
  $$insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, client_id)
    select user_id, id, '00000000-0000-0000-0000-00000000e511', 1, 1, 1, '00000000-0000-0000-0000-00000000c504'
    from public.enrollments where user_id = '00000000-0000-0000-0000-00000000a501' and block_from = 2$$,
  '42501', null, 'but cannot file a session of the finished block under the new enrollment (no repeating)');
select lives_ok(
  $$insert into public.habit_checks (user_id, habit_id, day)
    select '00000000-0000-0000-0000-00000000a501', id, (select monday from test_days) from public.habits where position = 2$$,
  'and her habits reopen');
reset role;

-- The whole program ends at its last block; moving inside it finishes nothing.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000a502", "role": "authenticated"}';
select public.advance_week('00000000-0000-0000-0000-00000000aa51', 1, 1, '{}', null);
select public.advance_week('00000000-0000-0000-0000-00000000aa51', 1, 2, '{}', null);
select public.advance_week('00000000-0000-0000-0000-00000000aa51', 1, 3, '{}', null);
select results_eq(
  $$select block_position, week, moved from public.advance_week('00000000-0000-0000-0000-00000000aa51', 1, 4, '{}', null)$$,
  $$values (2, 1, true)$$, 'finishing block 1 of the whole program moves her into block 2');
reset role;
select is((select finished_on from public.enrollments where user_id = '00000000-0000-0000-0000-00000000a502'), null::date,
  'and the whole-program enrollment is not finished');

-- Months programs: the same step finishes nothing and logging stays open.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000a503", "role": "authenticated"}';
select public.advance_week('00000000-0000-0000-0000-00000000aa52', 1, 1, '{}', null);
select public.advance_week('00000000-0000-0000-0000-00000000aa52', 1, 2, '{}', null);
select public.advance_week('00000000-0000-0000-0000-00000000aa52', 1, 3, '{}', null);
select public.advance_week('00000000-0000-0000-0000-00000000aa52', 1, 4, '{}', null);
select lives_ok(
  $$insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, client_id)
    select user_id, id, '00000000-0000-0000-0000-00000000e521', 1, 4, 1, '00000000-0000-0000-0000-00000000c505'
    from public.enrollments where user_id = '00000000-0000-0000-0000-00000000a503'$$,
  'a program sold by months still logs after its last week');
reset role;
select is((select finished_on from public.enrollments where user_id = '00000000-0000-0000-0000-00000000a503'), null::date,
  'and is never marked finished');

-- The storefront reads each program's access mode; the helpers are closed to anonymous visitors.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000a503", "role": "authenticated"}';
select results_eq(
  $$select title, access_mode from public.storefront_programs() where id in ('00000000-0000-0000-0000-00000000aa51', '00000000-0000-0000-0000-00000000aa52') order by title$$,
  $$values ('Por avance'::text, 'progress'::text), ('Por meses', 'months')$$,
  'the storefront says how each program''s access works');
reset role;
set local role anon;
select throws_ok($$select public.enrollment_can_log(null)$$, '42501', null, 'anonymous visitors cannot ask the log rule');
reset role;

select * from finish();
rollback;
