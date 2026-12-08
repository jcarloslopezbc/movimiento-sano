-- Post-session diary on workout sessions (odd/tasks/e14-wix-parity.md S3): how she felt, what to
-- improve and the session RPE; she writes it on her own sessions only, staff read it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000d01', 'diary-a@test.local', '{}'),
  ('00000000-0000-0000-0000-000000000d02', 'diary-b@test.local', '{}'),
  ('00000000-0000-0000-0000-000000000d03', 'diary-coach@test.local', '{}');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-000000000d03';

insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-00000000ad01', 'diary', 'Diary', 'core_sano', 48, true);
insert into public.blocks (id, program_id, position, title) values
  ('00000000-0000-0000-0000-00000000bd01', '00000000-0000-0000-0000-00000000ad01', 1, 'B1');
insert into public.workout_templates (id, program_id, environment, level, title, cover_weeks) values
  ('00000000-0000-0000-0000-00000000cd01', '00000000-0000-0000-0000-00000000ad01', 'home', 'basic', 'R1', 4);
insert into public.block_templates (block_id, workout_template_id, week_offset) values
  ('00000000-0000-0000-0000-00000000bd01', '00000000-0000-0000-0000-00000000cd01', 0);
insert into public.workout_days (id, workout_template_id, week_from, week_to, day_index, title) values
  ('00000000-0000-0000-0000-00000000ed01', '00000000-0000-0000-0000-00000000cd01', 1, 4, 1, 'Day 1');
insert into public.enrollments (id, user_id, program_id, status, starts_on, source) values
  ('00000000-0000-0000-0000-00000000fd01', '00000000-0000-0000-0000-000000000d01', '00000000-0000-0000-0000-00000000ad01', 'active', public.access_today(), 'manual');
insert into public.workout_sessions (id, user_id, enrollment_id, workout_day_id, block_position, week, day_index, completed_at, client_id) values
  ('00000000-0000-0000-0000-00000000dd01', '00000000-0000-0000-0000-000000000d01', '00000000-0000-0000-0000-00000000fd01',
   '00000000-0000-0000-0000-00000000ed01', 1, 1, 1, now(), '00000000-0000-0000-0000-00000000dc01');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000d01", "role": "authenticated"}';

select lives_ok(
  $$update public.workout_sessions set feeling = 'Con energía', to_improve = 'Bajar más lento', session_rpe = 8
     where id = '00000000-0000-0000-0000-00000000dd01'$$,
  'a student writes the diary of her completed session');
select is(
  (select row(feeling, to_improve, session_rpe::text) from public.workout_sessions where id = '00000000-0000-0000-0000-00000000dd01'),
  row('Con energía'::text, 'Bajar más lento'::text, '8.0'::text),
  'she reads her diary back');
select throws_ok(
  $$update public.workout_sessions set session_rpe = 11 where id = '00000000-0000-0000-0000-00000000dd01'$$,
  '23514', null, 'the session RPE is 1 to 10');
select throws_ok(
  $$update public.workout_sessions set feeling = repeat('x', 1001) where id = '00000000-0000-0000-0000-00000000dd01'$$,
  '23514', null, 'how she felt is at most 1000 characters');
select throws_ok(
  $$update public.workout_sessions set to_improve = repeat('x', 1001) where id = '00000000-0000-0000-0000-00000000dd01'$$,
  '23514', null, 'what to improve is at most 1000 characters');

select throws_ok(
  $$update public.workout_sessions set user_id = '00000000-0000-0000-0000-000000000d02' where id = '00000000-0000-0000-0000-00000000dd01'$$,
  '42501', null, 'the diary grant does not let her move the session to another student');

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000d02", "role": "authenticated"}';
update public.workout_sessions set feeling = 'ajeno' where id = '00000000-0000-0000-0000-00000000dd01';
select is(
  (select count(*)::int from public.workout_sessions where id = '00000000-0000-0000-0000-00000000dd01'), 0,
  'another student neither reads nor writes her diary');

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000d03", "role": "authenticated"}';
select is(
  (select feeling from public.workout_sessions where id = '00000000-0000-0000-0000-00000000dd01'), 'Con energía',
  'staff read the diary, untouched by another student');
update public.workout_sessions set feeling = 'coach' where id = '00000000-0000-0000-0000-00000000dd01';
select is(
  (select feeling from public.workout_sessions where id = '00000000-0000-0000-0000-00000000dd01'), 'Con energía',
  'staff do not write her diary');

-- Once her day is locked (the enrollment has not started), she can no longer write the diary.
reset role;
update public.enrollments set starts_on = public.access_today() + 400 where id = '00000000-0000-0000-0000-00000000fd01';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000d01", "role": "authenticated"}';
select throws_ok(
  $$update public.workout_sessions set feeling = 'locked' where id = '00000000-0000-0000-0000-00000000dd01'$$,
  '42501', null, 'no diary writes once the day is locked');

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok(
  $$select feeling from public.workout_sessions$$,
  '42501', null, 'anonymous visitors cannot read diaries');

select * from finish();
rollback;
