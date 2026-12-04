-- Workout sessions and set logs (docs/technical-spec.md §4.3, §4.4; odd/tasks/e5-workout-session.md S3).
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000a01', 'log-student-a@test.local', '{}'),
  ('00000000-0000-0000-0000-000000000a02', 'log-student-b@test.local', '{}'),
  ('00000000-0000-0000-0000-000000000a03', 'log-coach@test.local', '{}');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-000000000a03';

-- One program: block 1 (open) maps to routine R1; block 5 (locked for everyone) maps to R2.
insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-00000000a401', 'logs-a', 'Logs', 'core_sano', 48, true);
insert into public.blocks (id, program_id, position, title) values
  ('00000000-0000-0000-0000-00000000b401', '00000000-0000-0000-0000-00000000a401', 1, 'B1'),
  ('00000000-0000-0000-0000-00000000b405', '00000000-0000-0000-0000-00000000a401', 5, 'B5');
insert into public.workout_templates (id, program_id, environment, level, title, cover_weeks) values
  ('00000000-0000-0000-0000-00000000c401', '00000000-0000-0000-0000-00000000a401', 'gym', 'basic', 'R1', 4),
  ('00000000-0000-0000-0000-00000000c402', '00000000-0000-0000-0000-00000000a401', 'gym', 'advanced', 'R2', 4);
insert into public.block_templates (block_id, workout_template_id, week_offset) values
  ('00000000-0000-0000-0000-00000000b401', '00000000-0000-0000-0000-00000000c401', 0),
  ('00000000-0000-0000-0000-00000000b405', '00000000-0000-0000-0000-00000000c402', 0);
insert into public.workout_days (id, workout_template_id, week_from, week_to, day_index, title) values
  ('00000000-0000-0000-0000-00000000e401', '00000000-0000-0000-0000-00000000c401', 1, 4, 1, 'Open 1'),
  ('00000000-0000-0000-0000-00000000e402', '00000000-0000-0000-0000-00000000c401', 1, 4, 2, 'Open 2'),
  ('00000000-0000-0000-0000-00000000e405', '00000000-0000-0000-0000-00000000c402', 1, 4, 1, 'Locked');
insert into public.exercises (id, name) values ('00000000-0000-0000-0000-00000000f401', 'Logs squat');
insert into public.day_exercises (id, workout_day_id, position, exercise_id, sets_scheme) values
  ('00000000-0000-0000-0000-000000001401', '00000000-0000-0000-0000-00000000e401', 1, '00000000-0000-0000-0000-00000000f401', '[{"reps": 10, "count": 3}]'),
  ('00000000-0000-0000-0000-000000001402', '00000000-0000-0000-0000-00000000e402', 1, '00000000-0000-0000-0000-00000000f401', '[{"reps": 10, "count": 3}]'),
  ('00000000-0000-0000-0000-000000001405', '00000000-0000-0000-0000-00000000e405', 1, '00000000-0000-0000-0000-00000000f401', '[{"reps": 10, "count": 3}]');
insert into public.enrollments (id, user_id, program_id, status, starts_on, source) values
  ('00000000-0000-0000-0000-000000002401', '00000000-0000-0000-0000-000000000a01', '00000000-0000-0000-0000-00000000a401', 'active', public.access_today(), 'manual'),
  ('00000000-0000-0000-0000-000000002402', '00000000-0000-0000-0000-000000000a02', '00000000-0000-0000-0000-00000000a401', 'active', public.access_today(), 'manual');

-- Student A also has an enrollment in another program (regression: a session must pair an
-- enrollment with a day of the same program).
insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-00000000a402', 'logs-b', 'Logs B', 'core_sano', 48, true);
insert into public.enrollments (id, user_id, program_id, status, starts_on, source) values
  ('00000000-0000-0000-0000-000000002411', '00000000-0000-0000-0000-000000000a01', '00000000-0000-0000-0000-00000000a402', 'active', public.access_today(), 'manual');

-- Student A logs a workout.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000a01", "role": "authenticated"}';

select lives_ok(
  $$insert into public.workout_sessions (id, user_id, enrollment_id, workout_day_id, block_position, week, day_index, client_id)
    values ('00000000-0000-0000-0000-000000003401', '00000000-0000-0000-0000-000000000a01', '00000000-0000-0000-0000-000000002401',
            '00000000-0000-0000-0000-00000000e401', 1, 1, 1, '00000000-0000-0000-0000-00000000c001')$$,
  'a student opens a session on a day she has unlocked');
select throws_ok(
  $$insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, client_id)
    values ('00000000-0000-0000-0000-000000000a01', '00000000-0000-0000-0000-000000002411',
            '00000000-0000-0000-0000-00000000e402', 1, 1, 2, '00000000-0000-0000-0000-00000000c0b1')$$,
  '42501', null, 'a session pairs her enrollment with a day of the same program');
select is(
  (select day_index::int from public.workout_sessions), 1, 'she reads her own session');
select lives_ok(
  $$insert into public.set_logs (id, session_id, day_exercise_id, set_index, weight_kg, reps, rpe, client_id)
    values ('00000000-0000-0000-0000-000000004401', '00000000-0000-0000-0000-000000003401', '00000000-0000-0000-0000-000000001401',
            1, 40, 10, 7.5, '00000000-0000-0000-0000-00000000d001')$$,
  'she logs a set in her session');
select lives_ok(
  $$insert into public.set_logs (session_id, day_exercise_id, set_index, weight_kg, reps, rpe, client_id)
    values ('00000000-0000-0000-0000-000000003401', '00000000-0000-0000-0000-000000001401', 1, 42.5, 9, 8, '00000000-0000-0000-0000-00000000d001')
    on conflict (client_id) do update set weight_kg = excluded.weight_kg, reps = excluded.reps, rpe = excluded.rpe$$,
  'a retry with the same client id is an upsert');
select is(
  (select weight_kg from public.set_logs), 42.50, 'the retry updated the set');
select is(
  (select count(*)::int from public.set_logs), 1, 'the retry did not duplicate the set');
select throws_ok(
  $$insert into public.set_logs (session_id, day_exercise_id, set_index, weight_kg, client_id)
    values ('00000000-0000-0000-0000-000000003401', '00000000-0000-0000-0000-000000001401', 1, 50, '00000000-0000-0000-0000-00000000d002')$$,
  '23505', null, 'the same set number of an exercise is logged once per session');
select lives_ok(
  $$insert into public.set_logs (session_id, day_exercise_id, set_index, duration_s, client_id)
    values ('00000000-0000-0000-0000-000000003401', '00000000-0000-0000-0000-000000001401', 2, 30, '00000000-0000-0000-0000-00000000d003')$$,
  'a timed set stores seconds and no weight');
select throws_ok(
  $$insert into public.set_logs (session_id, day_exercise_id, set_index, rpe, client_id)
    values ('00000000-0000-0000-0000-000000003401', '00000000-0000-0000-0000-000000001401', 3, 11, '00000000-0000-0000-0000-00000000d004')$$,
  '23514', null, 'an RPE above 10 is refused');
select throws_ok(
  $$insert into public.set_logs (session_id, day_exercise_id, set_index, weight_kg, client_id)
    values ('00000000-0000-0000-0000-000000003401', '00000000-0000-0000-0000-000000001401', 3, -1, '00000000-0000-0000-0000-00000000d005')$$,
  '23514', null, 'a negative weight is refused');
select throws_ok(
  $$insert into public.set_logs (session_id, day_exercise_id, set_index, reps, client_id)
    values ('00000000-0000-0000-0000-000000003401', '00000000-0000-0000-0000-000000001401', 3, -2, '00000000-0000-0000-0000-00000000d006')$$,
  '23514', null, 'negative reps are refused');
select throws_ok(
  $$insert into public.set_logs (session_id, day_exercise_id, set_index, client_id)
    values ('00000000-0000-0000-0000-000000003401', '00000000-0000-0000-0000-000000001401', 0, '00000000-0000-0000-0000-00000000d007')$$,
  '23514', null, 'set numbers start at 1');
select throws_ok(
  $$insert into public.set_logs (session_id, day_exercise_id, set_index, client_id)
    values ('00000000-0000-0000-0000-000000003401', '00000000-0000-0000-0000-000000001402', 1, '00000000-0000-0000-0000-00000000d008')$$,
  '42501', null, 'a set belongs to an exercise of the session''s day');

select throws_ok(
  $$insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, client_id)
    values ('00000000-0000-0000-0000-000000000a01', '00000000-0000-0000-0000-000000002401',
            '00000000-0000-0000-0000-00000000e405', 5, 1, 1, '00000000-0000-0000-0000-00000000c002')$$,
  '42501', null, 'a day she has not unlocked is refused');
select throws_ok(
  $$insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, client_id)
    values ('00000000-0000-0000-0000-000000000a01', '00000000-0000-0000-0000-000000002402',
            '00000000-0000-0000-0000-00000000e401', 1, 1, 1, '00000000-0000-0000-0000-00000000c003')$$,
  '42501', null, 'another student''s enrollment is refused');
select throws_ok(
  $$insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, client_id)
    values ('00000000-0000-0000-0000-000000000a02', '00000000-0000-0000-0000-000000002402',
            '00000000-0000-0000-0000-00000000e401', 1, 1, 1, '00000000-0000-0000-0000-00000000c004')$$,
  '42501', null, 'she cannot open a session for another student');
select throws_ok(
  $$update public.workout_sessions set enrollment_id = '00000000-0000-0000-0000-000000002402'$$,
  '42501', null, 'she cannot move a session to another enrollment');
select throws_ok(
  $$update public.workout_sessions set user_id = '00000000-0000-0000-0000-000000000a02'$$,
  '42501', null, 'she cannot hand a session to another student');
select lives_ok(
  $$update public.workout_sessions set completed_at = now()$$,
  'she finishes her session');
select isnt(
  (select completed_at from public.workout_sessions), null, 'finishing stamps the completion');
select throws_ok(
  $$delete from public.workout_sessions$$,
  '42501', null, 'she cannot delete a session');
select throws_ok(
  $$delete from public.set_logs$$,
  '42501', null, 'she cannot delete a set');

-- Student B sees nothing of A's and cannot write into it, not even through an upsert.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000a02", "role": "authenticated"}';
select is(
  (select count(*)::int from public.workout_sessions) + (select count(*)::int from public.set_logs),
  0, 'another student reads no sessions or sets');
select throws_ok(
  $$insert into public.set_logs (session_id, day_exercise_id, set_index, weight_kg, client_id)
    values ('00000000-0000-0000-0000-000000003401', '00000000-0000-0000-0000-000000001401', 5, 99, '00000000-0000-0000-0000-00000000d009')$$,
  '42501', null, 'a set cannot go into someone else''s session');
select throws_ok(
  $$insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, client_id)
    values ('00000000-0000-0000-0000-000000000a02', '00000000-0000-0000-0000-000000002402',
            '00000000-0000-0000-0000-00000000e401', 1, 1, 1, '00000000-0000-0000-0000-00000000c001')
    on conflict (client_id) do update set completed_at = null$$,
  '42501', null, 'an upsert on someone else''s session client id is refused');
select throws_ok(
  $$insert into public.set_logs (session_id, day_exercise_id, set_index, weight_kg, client_id)
    values ('00000000-0000-0000-0000-000000003401', '00000000-0000-0000-0000-000000001401', 1, 1, '00000000-0000-0000-0000-00000000d001')
    on conflict (client_id) do update set weight_kg = excluded.weight_kg$$,
  '42501', null, 'an upsert on someone else''s set client id is refused');
select lives_ok(
  $$update public.set_logs set weight_kg = 1$$,
  'updating sets she cannot see changes nothing (the coach check below proves it)');

-- Staff read everything; anonymous visitors nothing.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000a03", "role": "authenticated"}';
select is(
  (select weight_kg from public.set_logs where client_id = '00000000-0000-0000-0000-00000000d001'),
  42.50, 'the coach reads a student''s set, untouched by the refused upserts');
reset role;
set local role anon;
select throws_ok(
  $$select * from public.workout_sessions$$,
  '42501', null, 'anonymous visitors cannot read sessions');
reset role;

select * from finish();
rollback;
