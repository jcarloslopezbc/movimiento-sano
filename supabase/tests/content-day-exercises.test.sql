-- Exercises of a routine day in the CMS: placed last, reordered per day (docs/technical-spec.md §7;
-- odd/tasks/e2-content.md S5, T3b-2).
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000401', 'student@test.local'),
  ('00000000-0000-0000-0000-0000000004c0', 'coach@test.local');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-0000000004c0';
insert into public.programs (id, slug, title, kind, duration_weeks) values
  ('00000000-0000-0000-0000-00000000a401', 'day-exercises-test', 'A', 'core_sano', 8);
insert into public.workout_templates (id, program_id, environment, level, title, cover_weeks) values
  ('00000000-0000-0000-0000-00000000c401', '00000000-0000-0000-0000-00000000a401', 'gym', 'basic', 'Gym', 4);
insert into public.workout_days (id, workout_template_id, week_from, week_to, day_index, title) values
  ('00000000-0000-0000-0000-00000000d401', '00000000-0000-0000-0000-00000000c401', 1, 4, 1, 'Pierna'),
  ('00000000-0000-0000-0000-00000000d402', '00000000-0000-0000-0000-00000000c401', 1, 4, 2, 'Torso');
insert into public.exercises (id, name) values
  ('00000000-0000-0000-0000-00000000f401', 'Sentadilla'),
  ('00000000-0000-0000-0000-00000000f402', 'Remo');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000004c0", "role": "authenticated"}';
insert into public.day_exercises (id, workout_day_id, position, exercise_id, sets_scheme) values
  ('00000000-0000-0000-0000-0000000de401', '00000000-0000-0000-0000-00000000d401', 1, '00000000-0000-0000-0000-00000000f401', '[{"reps":10,"count":3}]'),
  ('00000000-0000-0000-0000-0000000de402', '00000000-0000-0000-0000-00000000d401', 1, '00000000-0000-0000-0000-00000000f402', '[]'),
  ('00000000-0000-0000-0000-0000000de403', '00000000-0000-0000-0000-00000000d401', 99, '00000000-0000-0000-0000-00000000f401', '[]'),
  ('00000000-0000-0000-0000-0000000de4f1', '00000000-0000-0000-0000-00000000d402', 7, '00000000-0000-0000-0000-00000000f402', '[]');
select results_eq(
  $$select id::text, position::int from public.day_exercises
    where workout_day_id in ('00000000-0000-0000-0000-00000000d401', '00000000-0000-0000-0000-00000000d402')
    order by workout_day_id, position$$,
  $$values ('00000000-0000-0000-0000-0000000de401', 1),
           ('00000000-0000-0000-0000-0000000de402', 2),
           ('00000000-0000-0000-0000-0000000de403', 3),
           ('00000000-0000-0000-0000-0000000de4f1', 1)$$,
  'a new exercise goes last in its day, whatever position it was given');

update public.day_exercises set tempo = '3-1-2-0' where id = '00000000-0000-0000-0000-0000000de401';
select is(
  (select position from public.day_exercises where id = '00000000-0000-0000-0000-0000000de401'), 1::smallint,
  'editing an exercise keeps its position');

select lives_ok(
  $$select public.set_day_exercise_order('00000000-0000-0000-0000-00000000d401', array[
    '00000000-0000-0000-0000-0000000de403', '00000000-0000-0000-0000-0000000de401', '00000000-0000-0000-0000-0000000de402']::uuid[])$$,
  'staff reorder the exercises of a day in one call');
select results_eq(
  $$select id::text from public.day_exercises where workout_day_id = '00000000-0000-0000-0000-00000000d401' order by position$$,
  $$values ('00000000-0000-0000-0000-0000000de403'), ('00000000-0000-0000-0000-0000000de401'), ('00000000-0000-0000-0000-0000000de402')$$,
  'exercises take positions 1..n in the given order');
select is(
  (select position from public.day_exercises where id = '00000000-0000-0000-0000-0000000de4f1'), 1::smallint,
  'other days keep their order');
update public.day_exercises set workout_day_id = '00000000-0000-0000-0000-00000000d401'
  where id = '00000000-0000-0000-0000-0000000de401';
select is(
  (select position from public.day_exercises where id = '00000000-0000-0000-0000-0000000de401'), 2::smallint,
  'writing the same day again keeps the position');
update public.day_exercises set workout_day_id = '00000000-0000-0000-0000-00000000d401'
  where id = '00000000-0000-0000-0000-0000000de4f1';
select results_eq(
  $$select id::text, position::int from public.day_exercises
    where workout_day_id = '00000000-0000-0000-0000-00000000d401' order by position$$,
  $$values ('00000000-0000-0000-0000-0000000de403', 1),
           ('00000000-0000-0000-0000-0000000de401', 2),
           ('00000000-0000-0000-0000-0000000de402', 3),
           ('00000000-0000-0000-0000-0000000de4f1', 4)$$,
  'an exercise moved to another day goes last there');
update public.day_exercises set workout_day_id = '00000000-0000-0000-0000-00000000d402'
  where id = '00000000-0000-0000-0000-0000000de4f1';

select throws_ok(
  $$select public.set_day_exercise_order('00000000-0000-0000-0000-00000000d401', array[
    '00000000-0000-0000-0000-0000000de401', '00000000-0000-0000-0000-0000000de402']::uuid[])$$,
  '22023', 'the order must list every exercise of the day exactly once',
  'a partial list is refused');
select throws_ok(
  $$select public.set_day_exercise_order('00000000-0000-0000-0000-00000000d401', array[
    '00000000-0000-0000-0000-0000000de401', '00000000-0000-0000-0000-0000000de402', '00000000-0000-0000-0000-0000000de4f1']::uuid[])$$,
  '22023', 'the order must list every exercise of the day exactly once',
  'an exercise of another day is refused');
select throws_ok(
  $$select public.set_day_exercise_order('00000000-0000-0000-0000-00000000d401', array[
    '00000000-0000-0000-0000-0000000de401', '00000000-0000-0000-0000-0000000de401', '00000000-0000-0000-0000-0000000de402']::uuid[])$$,
  '22023', 'the order must list every exercise of the day exactly once',
  'a repeated exercise is refused');
select throws_ok(
  $$select public.set_day_exercise_order('00000000-0000-0000-0000-00000000d401', null)$$,
  '22023', 'the order must list every exercise of the day exactly once',
  'a null order is refused');
select throws_ok(
  $$select public.set_day_exercise_order('00000000-0000-0000-0000-00000000d401', array[
    null, '00000000-0000-0000-0000-0000000de401', '00000000-0000-0000-0000-0000000de402']::uuid[])$$,
  '22023', 'the order must list every exercise of the day exactly once',
  'a null element is refused');
select throws_ok(
  $$select public.set_day_exercise_order('00000000-0000-0000-0000-00000000d401', array[[
    '00000000-0000-0000-0000-0000000de403', '00000000-0000-0000-0000-0000000de401', '00000000-0000-0000-0000-0000000de402']]::uuid[])$$,
  '22023', 'the order must list every exercise of the day exactly once',
  'a two-dimensional order is refused');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000401", "role": "authenticated"}';
select throws_ok(
  $$select public.set_day_exercise_order('00000000-0000-0000-0000-00000000d401', array[
    '00000000-0000-0000-0000-0000000de401', '00000000-0000-0000-0000-0000000de402', '00000000-0000-0000-0000-0000000de403']::uuid[])$$,
  '42501', null, 'a student cannot reorder a day');
reset role;

set local role anon;
select throws_ok(
  $$select public.set_day_exercise_order('00000000-0000-0000-0000-00000000d401', array[]::uuid[])$$,
  '42501', null, 'anon cannot call set_day_exercise_order');
reset role;

select * from finish();
rollback;
