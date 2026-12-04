-- Routine standard: intensity and rest ranges, an alternative exercise, a routine progression text
-- (odd/tasks/e2-routine-standard.md S2-S4).
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into public.programs (id, slug, title, kind, duration_weeks) values
  ('00000000-0000-0000-0000-00000000a501', 'routine-standard-test', 'A', 'core_sano', 8);
insert into public.workout_templates (id, program_id, environment, level, title, cover_weeks) values
  ('00000000-0000-0000-0000-00000000c501', '00000000-0000-0000-0000-00000000a501', 'gym', 'basic', 'Gym', 8);
insert into public.workout_days (id, workout_template_id, week_from, week_to, day_index, title) values
  ('00000000-0000-0000-0000-00000000d501', '00000000-0000-0000-0000-00000000c501', 1, 2, 1, 'Pierna');
insert into public.exercises (id, name) values
  ('00000000-0000-0000-0000-00000000f501', 'Press militar con barra'),
  ('00000000-0000-0000-0000-00000000f502', 'Press militar en máquina');

select has_column('public', 'day_exercises', 'intensity_value_max', 'day exercises hold an intensity range end');
select has_column('public', 'day_exercises', 'rest_seconds_max', 'day exercises hold a rest range end');
select has_column('public', 'day_exercises', 'alternative_exercise_id', 'day exercises name an optional alternative');
select has_column('public', 'workout_templates', 'progression_md', 'routines hold a progression text');

select lives_ok(
  $$insert into public.day_exercises (id, workout_day_id, position, exercise_id, alternative_exercise_id, sets_scheme,
      rest_seconds, rest_seconds_max, intensity_type, intensity_value, intensity_value_max) values
    ('00000000-0000-0000-0000-0000000de501', '00000000-0000-0000-0000-00000000d501', 1,
     '00000000-0000-0000-0000-00000000f501', '00000000-0000-0000-0000-00000000f502',
     '[{"reps":10,"reps_max":15,"count":4}]', 120, 300, 'rpe', 9, 10)$$,
  'an exercise takes RPE 9-10, a rest of 2 to 5 minutes and an alternative');
select throws_ok(
  $$insert into public.day_exercises (workout_day_id, position, exercise_id, intensity_value_max) values
    ('00000000-0000-0000-0000-00000000d501', 2, '00000000-0000-0000-0000-00000000f501', 10)$$,
  '23514', null, 'an intensity range end needs its start');
select throws_ok(
  $$insert into public.day_exercises (workout_day_id, position, exercise_id, intensity_type, intensity_value, intensity_value_max) values
    ('00000000-0000-0000-0000-00000000d501', 2, '00000000-0000-0000-0000-00000000f501', 'rpe', 9, 9)$$,
  '23514', null, 'an intensity range ends above its start');
select throws_ok(
  $$insert into public.day_exercises (workout_day_id, position, exercise_id, rest_seconds_max) values
    ('00000000-0000-0000-0000-00000000d501', 2, '00000000-0000-0000-0000-00000000f501', 300)$$,
  '23514', null, 'a rest range end needs its start');
select throws_ok(
  $$insert into public.day_exercises (workout_day_id, position, exercise_id, rest_seconds, rest_seconds_max) values
    ('00000000-0000-0000-0000-00000000d501', 2, '00000000-0000-0000-0000-00000000f501', 300, 120)$$,
  '23514', null, 'a rest range ends above its start');
select throws_ok(
  $$insert into public.day_exercises (workout_day_id, position, exercise_id, alternative_exercise_id) values
    ('00000000-0000-0000-0000-00000000d501', 2, '00000000-0000-0000-0000-00000000f501', '00000000-0000-0000-0000-00000000f501')$$,
  '23514', null, 'an exercise is not its own alternative');

select throws_ok(
  $$insert into public.day_exercises (workout_day_id, position, exercise_id, rest_seconds, rest_seconds_max) values
    ('00000000-0000-0000-0000-00000000d501', 2, '00000000-0000-0000-0000-00000000f501', 120, 120)$$,
  '23514', null, 'a rest range cannot end at its start');
select throws_ok(
  $$insert into public.day_exercises (workout_day_id, position, exercise_id, intensity_type, intensity_value, intensity_value_max) values
    ('00000000-0000-0000-0000-00000000d501', 2, '00000000-0000-0000-0000-00000000f501', 'rpe', 9, 8)$$,
  '23514', null, 'an intensity range cannot end below its start');

delete from public.exercises where id = '00000000-0000-0000-0000-00000000f502';
select is(
  (select alternative_exercise_id from public.day_exercises where id = '00000000-0000-0000-0000-0000000de501'), null,
  'deleting the alternative from the catalog keeps the day exercise without it');

select throws_ok(
  $$delete from public.exercises where id = '00000000-0000-0000-0000-00000000f501'$$,
  '23503', null, 'the main exercise of a day cannot be deleted from the catalog');

update public.workout_templates set progression_md = 'Semanas 1-2: técnica (RPE 7-8).'
  where id = '00000000-0000-0000-0000-00000000c501';
select is(
  (select progression_md from public.workout_templates where id = '00000000-0000-0000-0000-00000000c501'),
  'Semanas 1-2: técnica (RPE 7-8).', 'a routine keeps its progression text');

select is(
  (select sets_scheme from public.day_exercises where id = '00000000-0000-0000-0000-0000000de501'),
  '[{"reps":10,"reps_max":15,"count":4}]'::jsonb, 'a rep range is stored as written');

select * from finish();
rollback;
