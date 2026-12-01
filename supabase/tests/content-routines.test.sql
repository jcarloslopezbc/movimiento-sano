-- Routines: a block maps only to a routine of its own program, and days and mapped blocks stay
-- inside the routine's weeks (odd/tasks/e2-content.md S1, T3b).
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into public.programs (id, slug, title, kind, duration_weeks) values
  ('00000000-0000-0000-0000-00000000a301', 'routines-a', 'A', 'core_sano', 8),
  ('00000000-0000-0000-0000-00000000a302', 'routines-b', 'B', 'core_sano', 8);
insert into public.blocks (id, program_id, position, title) values
  ('00000000-0000-0000-0000-00000000b301', '00000000-0000-0000-0000-00000000a301', 1, 'A1'),
  ('00000000-0000-0000-0000-00000000b302', '00000000-0000-0000-0000-00000000a302', 1, 'B1');
insert into public.workout_templates (id, program_id, environment, level, title, cover_weeks) values
  ('00000000-0000-0000-0000-00000000c301', '00000000-0000-0000-0000-00000000a301', 'gym', 'basic', 'Gym A', 8);

select lives_ok(
  $$insert into public.block_templates (id, block_id, workout_template_id, week_offset)
    values ('00000000-0000-0000-0000-00000000d301', '00000000-0000-0000-0000-00000000b301', '00000000-0000-0000-0000-00000000c301', 0)$$,
  'a block maps to a routine of its program');
select throws_ok(
  $$insert into public.block_templates (block_id, workout_template_id, week_offset)
    values ('00000000-0000-0000-0000-00000000b302', '00000000-0000-0000-0000-00000000c301', 0)$$,
  'RT001', 'a block maps only to a routine of its own program',
  'a block of another program is refused');
select throws_ok(
  $$update public.block_templates set block_id = '00000000-0000-0000-0000-00000000b302'
    where id = '00000000-0000-0000-0000-00000000d301'$$,
  'RT001', 'a block maps only to a routine of its own program',
  'an update cannot point the mapping at another program''s block');
select throws_ok(
  $$update public.workout_templates set program_id = '00000000-0000-0000-0000-00000000a302'
    where id = '00000000-0000-0000-0000-00000000c301'$$,
  '23514', 'a routine with mapped blocks cannot move to another program',
  'a mapped routine cannot move to another program');
select throws_ok(
  $$update public.blocks set program_id = '00000000-0000-0000-0000-00000000a302'
    where id = '00000000-0000-0000-0000-00000000b301'$$,
  '23514', 'a block mapped to routines cannot move to another program',
  'a mapped block cannot move to another program');
select ok(
  pg_get_functiondef('public.block_templates_check_program()'::regprocedure) ~* 'for share',
  'the mapping check locks both parents, so a concurrent move of either waits');


-- Weeks: the routine c301 is 8 weeks long; d301 uses weeks 1-4.
select throws_ok(
  $$insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title)
    values ('00000000-0000-0000-0000-00000000c301', 5, 9, 1, 'X')$$,
  'RT002', 'a day falls outside the routine''s weeks',
  'a day beyond the routine is refused');
select lives_ok(
  $$insert into public.workout_days (id, workout_template_id, week_from, week_to, day_index, title)
    values ('00000000-0000-0000-0000-00000000e301', '00000000-0000-0000-0000-00000000c301', 5, 6, 1, 'Inferior')$$,
  'a day inside the routine is saved');
select throws_ok(
  $$update public.workout_days set week_to = 9 where id = '00000000-0000-0000-0000-00000000e301'$$,
  'RT002', 'a day falls outside the routine''s weeks',
  'a day cannot be moved beyond the routine');
select throws_ok(
  $$update public.block_templates set week_offset = 5 where id = '00000000-0000-0000-0000-00000000d301'$$,
  'RT002', 'a mapped block falls outside the routine''s weeks',
  'a mapped block cannot end beyond the routine');
select throws_ok(
  $$update public.workout_templates set cover_weeks = 5 where id = '00000000-0000-0000-0000-00000000c301'$$,
  'RT002', 'a routine cannot end before its days and mapped blocks',
  'a routine cannot end before its days');
select lives_ok(
  $$delete from public.workout_days where id = '00000000-0000-0000-0000-00000000e301';
    update public.workout_templates set cover_weeks = 4 where id = '00000000-0000-0000-0000-00000000c301'$$,
  'a routine can shrink to the weeks it still uses');
select throws_ok(
  $$update public.workout_templates set cover_weeks = 3 where id = '00000000-0000-0000-0000-00000000c301'$$,
  'RT002', 'a routine cannot end before its days and mapped blocks',
  'a routine cannot end before its mapped blocks');
select ok(
  pg_get_functiondef('public.workout_days_check_weeks()'::regprocedure) ~* 'for share',
  'the day check locks the routine, so a concurrent change of its length waits');

select * from finish();
rollback;
