-- Routines: a block maps only to a routine of its own program (odd/tasks/e2-content.md S1, T3b).
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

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
  '23514', 'a block maps only to a routine of its own program',
  'a block of another program is refused');
select throws_ok(
  $$update public.block_templates set block_id = '00000000-0000-0000-0000-00000000b302'
    where id = '00000000-0000-0000-0000-00000000d301'$$,
  '23514', 'a block maps only to a routine of its own program',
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

select * from finish();
rollback;
