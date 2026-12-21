-- A session's block and week must be ones the routine day belongs to (odd/tasks/e27-strength-launch.md S7,
-- verifier note L16): otherwise a client could file a day of one block under another block's number and
-- log into a block outside what is open for her (for instance one she already finished).
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000a601', 'day-in-block@test.local');

-- Two blocks; each routine is mapped to its own block; days cover weeks 1-2 of their routine.
insert into public.programs (id, slug, title, duration_weeks, is_published, months_per_period, weeks_per_block, access_mode) values
  ('00000000-0000-0000-0000-00000000aa61', 'day-in-block', 'Día en bloque', 8, true, 1, 4, 'progress');
insert into public.blocks (id, program_id, position, title) values
  ('00000000-0000-0000-0000-00000000b611', '00000000-0000-0000-0000-00000000aa61', 1, 'B1'),
  ('00000000-0000-0000-0000-00000000b612', '00000000-0000-0000-0000-00000000aa61', 2, 'B2');
insert into public.workout_templates (id, program_id, environment, level, title, cover_weeks) values
  ('00000000-0000-0000-0000-00000000c611', '00000000-0000-0000-0000-00000000aa61', 'gym', 'basic', 'R1', 4),
  ('00000000-0000-0000-0000-00000000c612', '00000000-0000-0000-0000-00000000aa61', 'gym', 'basic', 'R2', 4);
insert into public.block_templates (block_id, workout_template_id, week_offset) values
  ('00000000-0000-0000-0000-00000000b611', '00000000-0000-0000-0000-00000000c611', 0),
  ('00000000-0000-0000-0000-00000000b612', '00000000-0000-0000-0000-00000000c612', 0);
insert into public.workout_days (id, workout_template_id, week_from, week_to, day_index, title) values
  ('00000000-0000-0000-0000-00000000e611', '00000000-0000-0000-0000-00000000c611', 1, 2, 1, 'B1 día 1'),
  ('00000000-0000-0000-0000-00000000e612', '00000000-0000-0000-0000-00000000c612', 1, 2, 1, 'B2 día 1');
insert into public.program_offers (id, program_id, title, periods, price_mxn, access_months) values
  ('00000000-0000-0000-0000-00000000ee61', '00000000-0000-0000-0000-00000000aa61', 'Todo', null, 5400, 12);

-- She buys the whole program: both blocks are hers and she starts at block 1, week 1.
set local role service_role;
select public.record_checkout('cs_dib_1', '00000000-0000-0000-0000-00000000a601', '00000000-0000-0000-0000-00000000ee61', 5400, true);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000a601", "role": "authenticated"}';

select lives_ok(
  $$insert into public.workout_sessions (id, user_id, enrollment_id, workout_day_id, block_position, week, day_index, client_id)
    select '00000000-0000-0000-0000-000000005611', user_id, id, '00000000-0000-0000-0000-00000000e611', 1, 1, 1, '00000000-0000-0000-0000-00000000c601'
    from public.enrollments where user_id = '00000000-0000-0000-0000-00000000a601'$$,
  'a day of block 1 filed as block 1, week 1 is accepted');

select throws_ok(
  $$insert into public.workout_sessions (id, user_id, enrollment_id, workout_day_id, block_position, week, day_index, client_id)
    select '00000000-0000-0000-0000-000000005612', user_id, id, '00000000-0000-0000-0000-00000000e611', 2, 1, 1, '00000000-0000-0000-0000-00000000c602'
    from public.enrollments where user_id = '00000000-0000-0000-0000-00000000a601'$$,
  '42501', null,
  'a day of block 1 filed under block 2 is refused');

select throws_ok(
  $$insert into public.workout_sessions (id, user_id, enrollment_id, workout_day_id, block_position, week, day_index, client_id)
    select '00000000-0000-0000-0000-000000005613', user_id, id, '00000000-0000-0000-0000-00000000e611', 1, 3, 1, '00000000-0000-0000-0000-00000000c603'
    from public.enrollments where user_id = '00000000-0000-0000-0000-00000000a601'$$,
  '42501', null,
  'a day filed under a week it does not cover is refused');

select throws_ok(
  $$update public.workout_sessions set block_position = 2 where id = '00000000-0000-0000-0000-000000005611'$$,
  null, null,
  'a session cannot be moved to another block afterwards');

reset role;
select * from finish();
rollback;
