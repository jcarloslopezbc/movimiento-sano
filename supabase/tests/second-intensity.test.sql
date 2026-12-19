-- A second intensity on another scale for one exercise: "RIR 2 / RPE 7-8" (Laura's 2027 program).
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into public.programs (id, slug, title, kind, duration_weeks) values
  ('00000000-0000-0000-0000-00000000a601', 'second-intensity-test', 'A', 'core_sano', 8);
insert into public.workout_templates (id, program_id, environment, level, title, cover_weeks) values
  ('00000000-0000-0000-0000-00000000c601', '00000000-0000-0000-0000-00000000a601', 'gym', 'basic', 'Gym', 8);
insert into public.workout_days (id, workout_template_id, week_from, week_to, day_index, title) values
  ('00000000-0000-0000-0000-00000000d601', '00000000-0000-0000-0000-00000000c601', 1, 2, 1, 'Pierna');
insert into public.exercises (id, name) values
  ('00000000-0000-0000-0000-00000000f601', 'Sentadilla goblet');

select has_column('public', 'day_exercises', 'second_intensity_type', 'day exercises hold a second intensity scale');

select lives_ok(
  $$insert into public.day_exercises (workout_day_id, position, exercise_id, intensity_type, intensity_value,
      second_intensity_type, second_intensity_value, second_intensity_value_max) values
    ('00000000-0000-0000-0000-00000000d601', 1, '00000000-0000-0000-0000-00000000f601', 'rir', 2, 'rpe', 7, 8)$$,
  'an exercise takes RIR 2 / RPE 7-8');
select lives_ok(
  $$insert into public.day_exercises (workout_day_id, position, exercise_id, intensity_type, intensity_value) values
    ('00000000-0000-0000-0000-00000000d601', 2, '00000000-0000-0000-0000-00000000f601', 'rpe', 8)$$,
  'an exercise keeps a single intensity');
select throws_ok(
  $$insert into public.day_exercises (workout_day_id, position, exercise_id, second_intensity_type, second_intensity_value) values
    ('00000000-0000-0000-0000-00000000d601', 3, '00000000-0000-0000-0000-00000000f601', 'rpe', 7)$$,
  '23514', null, 'a second intensity needs the first');
select throws_ok(
  $$insert into public.day_exercises (workout_day_id, position, exercise_id, intensity_type, intensity_value,
      second_intensity_type, second_intensity_value) values
    ('00000000-0000-0000-0000-00000000d601', 3, '00000000-0000-0000-0000-00000000f601', 'rir', 2, 'rir', 3)$$,
  '23514', null, 'a second intensity uses another scale');
select throws_ok(
  $$insert into public.day_exercises (workout_day_id, position, exercise_id, intensity_type, intensity_value,
      second_intensity_type) values
    ('00000000-0000-0000-0000-00000000d601', 3, '00000000-0000-0000-0000-00000000f601', 'rir', 2, 'rpe')$$,
  '23514', null, 'a second intensity scale needs its value');
select throws_ok(
  $$insert into public.day_exercises (workout_day_id, position, exercise_id, intensity_type, intensity_value,
      second_intensity_value) values
    ('00000000-0000-0000-0000-00000000d601', 3, '00000000-0000-0000-0000-00000000f601', 'rir', 2, 7)$$,
  '23514', null, 'a second intensity value needs its scale');
select throws_ok(
  $$insert into public.day_exercises (workout_day_id, position, exercise_id, intensity_type, intensity_value,
      second_intensity_type, second_intensity_value, second_intensity_value_max) values
    ('00000000-0000-0000-0000-00000000d601', 3, '00000000-0000-0000-0000-00000000f601', 'rir', 2, 'rpe', 8, 8)$$,
  '23514', null, 'a second intensity range ends above its start');

select * from finish();
rollback;
