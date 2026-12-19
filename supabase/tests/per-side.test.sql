-- The side mark of an exercise's reps: "10×3 por pierna" (Laura's 2027 program).
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into public.programs (id, slug, title, kind, duration_weeks) values
  ('00000000-0000-0000-0000-00000000a701', 'per-side-test', 'A', 'core_sano', 8);
insert into public.workout_templates (id, program_id, environment, level, title, cover_weeks) values
  ('00000000-0000-0000-0000-00000000c701', '00000000-0000-0000-0000-00000000a701', 'gym', 'basic', 'Gym', 8);
insert into public.workout_days (id, workout_template_id, week_from, week_to, day_index, title) values
  ('00000000-0000-0000-0000-00000000d701', '00000000-0000-0000-0000-00000000c701', 1, 2, 1, 'Pierna');
insert into public.exercises (id, name) values
  ('00000000-0000-0000-0000-00000000f701', 'Split squat');

select has_column('public', 'day_exercises', 'per_side', 'day exercises hold a side mark');
select is(
  enum_range(null::public.per_side)::text[], array['side', 'leg', 'arm'],
  'the mark is per side, per leg or per arm');
select lives_ok(
  $$insert into public.day_exercises (workout_day_id, position, exercise_id, per_side) values
    ('00000000-0000-0000-0000-00000000d701', 1, '00000000-0000-0000-0000-00000000f701', 'leg')$$,
  'an exercise takes 10×3 per leg');
select is(
  (select per_side from public.day_exercises
    where workout_day_id = '00000000-0000-0000-0000-00000000d701' and position = 1)::text, 'leg',
  'the mark is stored');

select * from finish();
rollback;
