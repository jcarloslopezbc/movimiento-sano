-- Block length per program (odd/tasks/e24-block-length.md T1: S1-S4, S9): a program's blocks last
-- 4 (default) or 8 weeks, and every week column, routine mapping, position move, check-in and the
-- fatigue streak follow that length.
begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000008a01', 'bl-whole@test.local'),
  ('00000000-0000-0000-0000-000000008a02', 'bl-last@test.local'),
  ('00000000-0000-0000-0000-000000008a03', 'bl-four@test.local'),
  ('00000000-0000-0000-0000-000000008a04', 'bl-streak@test.local'),
  ('00000000-0000-0000-0000-000000008a05', 'bl-gap@test.local'),
  ('00000000-0000-0000-0000-000000008ac0', 'bl-coach@test.local');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-000000008ac0';

-- A8 is an 8-week program with two blocks; B4 keeps the default length.
insert into public.programs (id, slug, title, kind, duration_weeks, is_published, weeks_per_block) values
  ('00000000-0000-0000-0000-00000000a801', 'block-length-8', 'Ocho', 'annual_guide', 16, true, 8);
insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-00000000a802', 'block-length-4', 'Cuatro', 'annual_guide', 4, true);
insert into public.blocks (id, program_id, position, title) values
  ('00000000-0000-0000-0000-00000000b801', '00000000-0000-0000-0000-00000000a801', 1, 'A1'),
  ('00000000-0000-0000-0000-00000000b802', '00000000-0000-0000-0000-00000000a801', 2, 'A2'),
  ('00000000-0000-0000-0000-00000000b803', '00000000-0000-0000-0000-00000000a802', 1, 'B1');
insert into public.workout_templates (id, program_id, environment, level, title, cover_weeks) values
  ('00000000-0000-0000-0000-00000000c801', '00000000-0000-0000-0000-00000000a801', 'gym', 'basic', 'R8', 8),
  ('00000000-0000-0000-0000-00000000c802', '00000000-0000-0000-0000-00000000a802', 'gym', 'basic', 'R4', 8),
  ('00000000-0000-0000-0000-00000000c803', '00000000-0000-0000-0000-00000000a801', 'home', 'basic', 'R7', 7);
insert into public.workout_days (id, workout_template_id, week_from, week_to, day_index, title) values
  ('00000000-0000-0000-0000-00000000e801', '00000000-0000-0000-0000-00000000c801', 5, 8, 1, 'Late weeks'),
  ('00000000-0000-0000-0000-00000000e802', '00000000-0000-0000-0000-00000000c802', 5, 8, 1, 'Late weeks');
insert into public.block_templates (block_id, workout_template_id, week_offset) values
  ('00000000-0000-0000-0000-00000000b803', '00000000-0000-0000-0000-00000000c802', 0);
insert into public.enrollments (id, user_id, program_id, status, starts_on, source, block_from, block_to) values
  ('00000000-0000-0000-0000-00000000e8a1', '00000000-0000-0000-0000-000000008a01', '00000000-0000-0000-0000-00000000a801', 'active', public.access_today() - 3, 'manual', null, null),
  ('00000000-0000-0000-0000-00000000e8a2', '00000000-0000-0000-0000-000000008a02', '00000000-0000-0000-0000-00000000a801', 'active', public.access_today() - 3, 'manual', 1, 1),
  ('00000000-0000-0000-0000-00000000e8a3', '00000000-0000-0000-0000-000000008a03', '00000000-0000-0000-0000-00000000a802', 'active', public.access_today() - 3, 'manual', null, null),
  ('00000000-0000-0000-0000-00000000e8a4', '00000000-0000-0000-0000-000000008a04', '00000000-0000-0000-0000-00000000a801', 'active', public.access_today() - 3, 'manual', null, null),
  ('00000000-0000-0000-0000-00000000e8a5', '00000000-0000-0000-0000-000000008a05', '00000000-0000-0000-0000-00000000a801', 'active', public.access_today() - 3, 'manual', null, null);

-- S1: the length is per program; every current program keeps 4.
select is((select weeks_per_block from public.programs where id = '00000000-0000-0000-0000-00000000a802'), 4::smallint, 'a program has 4-week blocks by default');
select throws_ok(
  $$update public.programs set weeks_per_block = 6 where id = '00000000-0000-0000-0000-00000000a802'$$,
  '23514', null, 'a block lasts 4 or 8 weeks');
select is((select weeks_per_block from public.programs where id = '00000000-0000-0000-0000-00000000a801'), 8::smallint, 'a program can have 8-week blocks');

-- S2: weeks of a block run 1..weeks_per_block.
select lives_ok(
  $$insert into public.weeks (block_id, position) values ('00000000-0000-0000-0000-00000000b801', 5)$$,
  'an 8-week block has a week 5');
select lives_ok(
  $$insert into public.weeks (block_id, position) values ('00000000-0000-0000-0000-00000000b801', 8)$$,
  'an 8-week block has a week 8');
select throws_ok(
  $$insert into public.weeks (block_id, position) values ('00000000-0000-0000-0000-00000000b801', 9)$$,
  '23514', null, 'no block has a week 9');
select throws_ok(
  $$insert into public.weeks (block_id, position) values ('00000000-0000-0000-0000-00000000b803', 5)$$,
  '23514', null, 'a 4-week block still has no week 5');

select lives_ok(
  $$insert into public.program_positions (user_id, program_id, block_position, week)
    values ('00000000-0000-0000-0000-000000008a01', '00000000-0000-0000-0000-00000000a801', 1, 4)$$,
  'a position starts at week 4 of an 8-week block');
select throws_ok(
  $$insert into public.program_positions (user_id, program_id, block_position, week)
    values ('00000000-0000-0000-0000-000000008a02', '00000000-0000-0000-0000-00000000a801', 1, 9)$$,
  '23514', null, 'no position is in week 9');
select throws_ok(
  $$insert into public.program_positions (user_id, program_id, block_position, week)
    values ('00000000-0000-0000-0000-000000008a03', '00000000-0000-0000-0000-00000000a802', 1, 5)$$,
  '23514', null, 'a 4-week program has no position in week 5');
select lives_ok(
  $$insert into public.program_positions (user_id, program_id, block_position, week)
    values ('00000000-0000-0000-0000-000000008a02', '00000000-0000-0000-0000-00000000a801', 1, 8)$$,
  'a position can be week 8 of an 8-week block');

select lives_ok(
  $$insert into public.week_advances (user_id, program_id, from_block, from_week, to_block, to_week, kind)
    values ('00000000-0000-0000-0000-000000008a01', '00000000-0000-0000-0000-00000000a801', 1, 7, 1, 8, 'coach')$$,
  'an advance can reach week 8 of an 8-week block');
select throws_ok(
  $$insert into public.week_advances (user_id, program_id, from_block, from_week, to_block, to_week, kind)
    values ('00000000-0000-0000-0000-000000008a01', '00000000-0000-0000-0000-00000000a801', 1, 8, 1, 9, 'coach')$$,
  '23514', null, 'no advance reaches week 9');
select throws_ok(
  $$insert into public.week_advances (user_id, program_id, from_block, from_week, to_block, to_week, kind)
    values ('00000000-0000-0000-0000-000000008a03', '00000000-0000-0000-0000-00000000a802', 1, 4, 1, 5, 'coach')$$,
  '23514', null, 'a 4-week program has no advance into week 5');

select lives_ok(
  $$insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, client_id)
    values ('00000000-0000-0000-0000-000000008a01', '00000000-0000-0000-0000-00000000e8a1', '00000000-0000-0000-0000-00000000e801', 1, 8, 1, '00000000-0000-0000-0000-00000000d8a1')$$,
  'a session can be trained in week 8 of an 8-week block');
select throws_ok(
  $$insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, client_id)
    values ('00000000-0000-0000-0000-000000008a01', '00000000-0000-0000-0000-00000000e8a1', '00000000-0000-0000-0000-00000000e801', 1, 9, 1, '00000000-0000-0000-0000-00000000d8a2')$$,
  '23514', null, 'no session is trained in week 9');
select throws_ok(
  $$insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, client_id)
    values ('00000000-0000-0000-0000-000000008a03', '00000000-0000-0000-0000-00000000e8a3', '00000000-0000-0000-0000-00000000e802', 1, 5, 1, '00000000-0000-0000-0000-00000000d8a3')$$,
  '23514', null, 'a 4-week program has no session in week 5');

-- S4: the monthly close-out is every 4th week of the block.
select lives_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000008a01', '00000000-0000-0000-0000-00000000e8a1', 'month', 1, 8, 5, true, false)$$,
  'the monthly close-out is allowed in week 8 of an 8-week block');
select lives_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000008a01', '00000000-0000-0000-0000-00000000e8a1', 'week', 1, 8, 5, true, false)$$,
  'the weekly check-in is allowed in week 8');
select throws_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000008a01', '00000000-0000-0000-0000-00000000e8a1', 'month', 1, 5, 5, true, false)$$,
  '23514', null, 'the monthly close-out is not for week 5');
select throws_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000008a01', '00000000-0000-0000-0000-00000000e8a1', 'week', 1, 9, 5, true, false)$$,
  '23514', null, 'no check-in is for week 9');
select throws_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000008a03', '00000000-0000-0000-0000-00000000e8a3', 'week', 1, 5, 5, true, false)$$,
  '23514', null, 'a 4-week program has no check-in for week 5');
select lives_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000008a03', '00000000-0000-0000-0000-00000000e8a3', 'month', 1, 4, 5, true, false)$$,
  'a 4-week program keeps its monthly close-out in week 4');

-- S3: routines map to blocks by the block's length.
select throws_ok(
  $$update public.programs set weeks_per_block = 4 where id = '00000000-0000-0000-0000-00000000a801'$$,
  '23514', null, 'the length cannot shrink below the weeks already stored');
select lives_ok(
  $$insert into public.block_templates (block_id, workout_template_id, week_offset)
    values ('00000000-0000-0000-0000-00000000b801', '00000000-0000-0000-0000-00000000c801', 0)$$,
  'an 8-week block maps to an 8-week routine');
select throws_ok(
  $$insert into public.block_templates (block_id, workout_template_id, week_offset)
    values ('00000000-0000-0000-0000-00000000b802', '00000000-0000-0000-0000-00000000c803', 0)$$,
  'RT002', 'a mapped block falls outside the routine''s weeks', 'a 7-week routine cannot cover an 8-week block');
select throws_ok(
  $$update public.workout_templates set cover_weeks = 7 where id = '00000000-0000-0000-0000-00000000c801'$$,
  'RT002', 'a routine cannot end before its days and mapped blocks', 'a mapped routine cannot shrink under the block''s 8 weeks');

-- S2, S4: the student's moves and the current check-in.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000008a01", "role": "authenticated"}';
select is(public.check_in_is_current('00000000-0000-0000-0000-00000000e8a1', 'month', 1, 4), true, 'the monthly close-out is current in week 4 of an 8-week block');
select results_eq(
  $$select block_position, week, moved from public.advance_week('00000000-0000-0000-0000-00000000a801', 1, 4, '{}', null)$$,
  $$values (1, 5, true)$$,
  'week 4 moves to week 5 inside an 8-week block');
select is(public.check_in_is_current('00000000-0000-0000-0000-00000000e8a1', 'month', 1, 5), false, 'the monthly close-out is not current in week 5');
reset role;
update public.program_positions set week = 8 where user_id = '00000000-0000-0000-0000-000000008a01';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000008a01", "role": "authenticated"}';
select results_eq(
  $$select block_position, week, moved from public.advance_week('00000000-0000-0000-0000-00000000a801', 1, 8, '{}', null)$$,
  $$values (2, 1, true)$$,
  'week 8 moves to week 1 of the next block she bought');

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000008a02", "role": "authenticated"}';
select results_eq(
  $$select block_position, week, moved from public.advance_week('00000000-0000-0000-0000-00000000a801', 1, 8, '{}', null)$$,
  $$values (1, 8, false)$$,
  'week 8 of her last bought block does not move');
select is(public.check_in_is_current('00000000-0000-0000-0000-00000000e8a2', 'month', 1, 8), true, 'the monthly close-out is current in week 8');
select is(public.workout_day_unlocked('00000000-0000-0000-0000-00000000e801'), true, 'routine weeks 5-8 unlock in an 8-week block at offset 0');

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000008a03", "role": "authenticated"}';
select is(public.workout_day_unlocked('00000000-0000-0000-0000-00000000e802'), false, 'routine weeks 5-8 stay locked in a 4-week block at offset 0');

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000008ac0", "role": "authenticated"}';
select results_eq(
  $$select block_position, week from public.set_program_position('00000000-0000-0000-0000-00000000e8a1', 1, 8)$$,
  $$values (1, 8)$$,
  'the coach places her in week 8 of an 8-week block');
select throws_ok(
  $$select public.set_program_position('00000000-0000-0000-0000-00000000e8a1', 1, 9)$$,
  '22023', 'weeks are 1-8', 'weeks of an 8-week block are 1-8');
select throws_ok(
  $$select public.set_program_position('00000000-0000-0000-0000-00000000e8a3', 1, 8)$$,
  '22023', 'weeks are 1-4', 'a 4-week program still has weeks 1-4');
reset role;

-- She bought block 1 only but is stored beyond it: the last week of the last block she bought.
update public.program_positions set block_position = 2, week = 3 where user_id = '00000000-0000-0000-0000-000000008a02';
select results_eq(
  $$select block_position, week from public.program_position('00000000-0000-0000-0000-000000008a02', '00000000-0000-0000-0000-00000000a801')$$,
  $$values (1, 8)$$,
  'without a later block she is on the last week of her last bought block');

-- S9: weeks count consecutively with the program's block length.
insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain) values
  ('00000000-0000-0000-0000-000000008a04', '00000000-0000-0000-0000-00000000e8a4', 'week', 1, 8, 9, true, false),
  ('00000000-0000-0000-0000-000000008a04', '00000000-0000-0000-0000-00000000e8a4', 'week', 2, 1, 9, true, false),
  ('00000000-0000-0000-0000-000000008a05', '00000000-0000-0000-0000-00000000e8a5', 'week', 1, 4, 9, true, false),
  ('00000000-0000-0000-0000-000000008a05', '00000000-0000-0000-0000-00000000e8a5', 'week', 2, 1, 9, true, false);
select public.generate_alerts();
select is((select count(*)::int from public.alerts where user_id = '00000000-0000-0000-0000-000000008a04' and kind = 'high_fatigue_streak'), 1,
  'week 8 of block 1 and week 1 of block 2 are consecutive weeks of an 8-week program');
select is((select count(*)::int from public.alerts where user_id = '00000000-0000-0000-0000-000000008a05' and kind = 'high_fatigue_streak'), 0,
  'week 4 of block 1 and week 1 of block 2 are not consecutive in an 8-week program');

-- Verifier follow-ups: a block moved to a shorter program and a program grown past a mapped routine
-- are both refused.
set local role postgres;
insert into public.blocks (id, program_id, position, title) values
  ('00000000-0000-0000-0000-00000000b804', '00000000-0000-0000-0000-00000000a801', 3, 'A3');
insert into public.weeks (block_id, position) values ('00000000-0000-0000-0000-00000000b804', 7);
select throws_ok($$update public.blocks set program_id = '00000000-0000-0000-0000-00000000a802' where id = '00000000-0000-0000-0000-00000000b804'$$,
  '23514', null, 'a block with week 7 cannot move to a 4-week program');
insert into public.workout_templates (id, program_id, environment, level, title, cover_weeks) values
  ('00000000-0000-0000-0000-00000000c804', '00000000-0000-0000-0000-00000000a802', 'home', 'basic', 'R4 home', 4);
insert into public.block_templates (block_id, workout_template_id, week_offset) values
  ('00000000-0000-0000-0000-00000000b803', '00000000-0000-0000-0000-00000000c804', 0);
select throws_ok($$update public.programs set weeks_per_block = 8 where id = '00000000-0000-0000-0000-00000000a802'$$,
  'RT002', null, 'a program cannot grow past a mapped 4-week routine');

select * from finish();
rollback;
