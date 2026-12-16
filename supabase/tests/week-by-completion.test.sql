-- Week by completion (odd/tasks/e21-week-by-completion.md S2, S4, S5, S7, S8): the position in a
-- program is stored per student and program, moves only with the student's "next week" button or
-- the coach's selector, and every content gate reads it instead of the calendar.
begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

-- Fixtures (as postgres): a 3-block program; enrollments that started 40 days ago (the calendar
-- would say block 2, week 2).
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000002101', 'whole@test.local'),
  ('00000000-0000-0000-0000-000000002102', 'step@test.local'),
  ('00000000-0000-0000-0000-000000002103', 'later@test.local'),
  ('00000000-0000-0000-0000-000000002104', 'backfill@test.local'),
  ('00000000-0000-0000-0000-000000002105', 'none@test.local'),
  ('00000000-0000-0000-0000-0000000021c0', 'coach@test.local');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-0000000021c0';
insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-00000000a211', 'week-by-completion', 'Semanas', 'annual_guide', 12, true);
insert into public.blocks (id, program_id, position, title) values
  ('00000000-0000-0000-0000-00000000b211', '00000000-0000-0000-0000-00000000a211', 1, 'Uno'),
  ('00000000-0000-0000-0000-00000000b212', '00000000-0000-0000-0000-00000000a211', 2, 'Dos'),
  ('00000000-0000-0000-0000-00000000b213', '00000000-0000-0000-0000-00000000a211', 3, 'Tres');
insert into public.enrollments (id, user_id, program_id, status, starts_on, source, block_from, block_to) values
  ('00000000-0000-0000-0000-00000000e211', '00000000-0000-0000-0000-000000002101', '00000000-0000-0000-0000-00000000a211', 'active', public.access_today() - 40, 'manual', null, null),
  ('00000000-0000-0000-0000-00000000e212', '00000000-0000-0000-0000-000000002102', '00000000-0000-0000-0000-00000000a211', 'active', public.access_today() - 40, 'manual', 1, 1),
  ('00000000-0000-0000-0000-00000000e213', '00000000-0000-0000-0000-000000002103', '00000000-0000-0000-0000-00000000a211', 'active', public.access_today() - 40, 'manual', 2, 3);

-- S2: without a stored position she starts at the first block she bought, week 1, whatever the date.
select results_eq(
  $$select block_position, week, enrollment_id from public.program_position('00000000-0000-0000-0000-000000002101', '00000000-0000-0000-0000-00000000a211')$$,
  $$values (1, 1, '00000000-0000-0000-0000-00000000e211'::uuid)$$,
  'a new enrollment starts at block 1, week 1, 40 days after its start');
select results_eq(
  $$select block_position, week from public.program_position('00000000-0000-0000-0000-000000002103', '00000000-0000-0000-0000-00000000a211')$$,
  $$values (2, 1)$$,
  'an enrollment bought from block 2 starts at block 2, week 1');
select is(public.block_unlocked('00000000-0000-0000-0000-000000002101', '00000000-0000-0000-0000-00000000b211'), true, 'her current block is unlocked');
select is(public.block_unlocked('00000000-0000-0000-0000-000000002101', '00000000-0000-0000-0000-00000000b212'), false, 'the next block stays locked although the calendar reached it');

-- S5: the student advances with the button.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000002101", "role": "authenticated"}';
select results_eq(
  $$select block_position, week, moved from public.advance_week('00000000-0000-0000-0000-00000000a211', 1, 1, '{3,5}', '  Me lastimé la rodilla  ')$$,
  $$values (1, 2, true)$$,
  'the button moves her from week 1 to week 2 of the same block');
select results_eq(
  $$select block_position, week, moved from public.advance_week('00000000-0000-0000-0000-00000000a211', 1, 1, '{}', null)$$,
  $$values (1, 2, false)$$,
  'a second press for the week she already left changes nothing (double tap, two tabs)');
select results_eq(
  $$select from_block, from_week, to_block, to_week, missing_days, reason, kind::text from public.week_advances
    where user_id = '00000000-0000-0000-0000-000000002101'$$,
  $$values (1::smallint, 1::smallint, 1::smallint, 2::smallint, '{3,5}'::smallint[], 'Me lastimé la rodilla', 'student')$$,
  'the advance keeps the missing days and the trimmed reason for the coach, once');
select results_eq(
  $$select block_position, week from public.program_position('00000000-0000-0000-0000-000000002101', '00000000-0000-0000-0000-00000000a211')$$,
  $$values (1, 2)$$,
  'her position is stored');
select is(public.check_in_is_current('00000000-0000-0000-0000-00000000e211', 'week', 1, 2), true, 'the check-in of her current week is current');
select is(public.check_in_is_current('00000000-0000-0000-0000-00000000e211', 'week', 1, 1), false, 'the check-in of the week she left is not');
select advance_week('00000000-0000-0000-0000-00000000a211', 1, 2, '{}', '   ');
select is((select reason from public.week_advances where user_id = '00000000-0000-0000-0000-000000002101' and from_week = 2), null, 'a blank reason is stored as none');
select advance_week('00000000-0000-0000-0000-00000000a211', 1, 3, '{}', null);
select results_eq(
  $$select block_position, week, moved from public.advance_week('00000000-0000-0000-0000-00000000a211', 1, 4, '{}', null)$$,
  $$values (2, 1, true)$$,
  'S4: week 4 moves to week 1 of the next block she bought');
select is(public.block_unlocked('00000000-0000-0000-0000-000000002101', '00000000-0000-0000-0000-00000000b212'), true, 'the next block opens');
select is(public.block_unlocked('00000000-0000-0000-0000-000000002101', '00000000-0000-0000-0000-00000000b211'), true, 'the block she finished stays readable');
select is(public.check_in_is_current('00000000-0000-0000-0000-00000000e211', 'month', 2, 1), false, 'the monthly close-out is only for week 4');
select throws_ok(
  $$select public.advance_week('00000000-0000-0000-0000-00000000a211', 2, 1, '{6}', null)$$,
  '22023', null, 'missing days are days 1-5');
select throws_ok(
  $$select public.advance_week('00000000-0000-0000-0000-00000000a211', 2, 1, '{}', repeat('x', 1001))$$,
  '22023', null, 'the reason has at most 1000 characters');
select throws_ok(
  $$select public.advance_week('00000000-0000-0000-0000-00000000a211', 2, 1, '{2,2}', null)$$,
  '22023', null, 'a missing day is listed once');
select throws_ok(
  $$select public.advance_week('00000000-0000-0000-0000-00000000a211', 2, 1, array[1, null]::smallint[], null)$$,
  '22023', null, 'a missing day is never empty');
select throws_ok(
  $$insert into public.week_advances (user_id, program_id, to_block, to_week, kind) values ('00000000-0000-0000-0000-000000002101', '00000000-0000-0000-0000-00000000a211', 3, 1, 'student')$$,
  '42501', null, 'she cannot write an advance directly');
select results_eq(
  $$select count(*)::integer from public.program_position('00000000-0000-0000-0000-000000002102', '00000000-0000-0000-0000-00000000a211')$$,
  $$values (0)$$,
  'she cannot read another student''s position');
select throws_ok(
  $$insert into public.program_positions (user_id, program_id, block_position, week) values ('00000000-0000-0000-0000-000000002101', '00000000-0000-0000-0000-00000000a211', 3, 4)$$,
  '42501', null, 'she cannot write her position directly');
select throws_ok(
  $$select public.set_program_position('00000000-0000-0000-0000-00000000e211', 3, 4)$$,
  '42501', null, 'she cannot use the coach selector');

-- S4: no next block bought: she stays on week 4 of her last block.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000002102", "role": "authenticated"}';
select advance_week('00000000-0000-0000-0000-00000000a211', 1, 1, '{}', null);
select advance_week('00000000-0000-0000-0000-00000000a211', 1, 2, '{}', null);
select advance_week('00000000-0000-0000-0000-00000000a211', 1, 3, '{}', null);
select results_eq(
  $$select block_position, week, moved from public.advance_week('00000000-0000-0000-0000-00000000a211', 1, 4, '{}', null)$$,
  $$values (1, 4, false)$$,
  'week 4 of her last bought block does not move');
select is((select count(*)::integer from public.week_advances where user_id = '00000000-0000-0000-0000-000000002102'), 3, 'a press that does not move records nothing');
select is((select count(*)::integer from public.week_advances where user_id = '00000000-0000-0000-0000-000000002101'), 0,
  'she reads none of another student''s advances (nor their reasons)');

-- S4: buying the next block (a new enrollment) neither moves her nor skips the rest of her block.
reset role;
insert into public.enrollments (id, user_id, program_id, status, starts_on, source, block_from, block_to) values
  ('00000000-0000-0000-0000-00000000e214', '00000000-0000-0000-0000-000000002102', '00000000-0000-0000-0000-00000000a211', 'active', public.access_today(), 'manual', 2, 2);
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000002102", "role": "authenticated"}';
select results_eq(
  $$select block_position, week, enrollment_id from public.program_position('00000000-0000-0000-0000-000000002102', '00000000-0000-0000-0000-00000000a211')$$,
  $$values (1, 4, '00000000-0000-0000-0000-00000000e212'::uuid)$$,
  'buying block 2 keeps her on block 1, week 4, in the enrollment that holds it');
select is(public.block_unlocked('00000000-0000-0000-0000-000000002102', '00000000-0000-0000-0000-00000000b212'), false, 'the block she bought stays locked until she gets there');
select results_eq(
  $$select block_position, week, moved from public.advance_week('00000000-0000-0000-0000-00000000a211', 1, 4, '{}', null)$$,
  $$values (2, 1, true)$$,
  'now week 4 moves to the block she bought');
select results_eq(
  $$select enrollment_id from public.program_position('00000000-0000-0000-0000-000000002102', '00000000-0000-0000-0000-00000000a211')$$,
  $$values ('00000000-0000-0000-0000-00000000e214'::uuid)$$,
  'her sessions now go to the enrollment that bought block 2');

-- S7: the coach selector.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000021c0", "role": "authenticated"}';
select results_eq(
  $$select block_position, week from public.set_program_position('00000000-0000-0000-0000-00000000e211', 3, 2)$$,
  $$values (3, 2)$$,
  'the coach moves her to block 3, week 2');
select results_eq(
  $$select block_position, week from public.program_position('00000000-0000-0000-0000-000000002101', '00000000-0000-0000-0000-00000000a211')$$,
  $$values (3, 2)$$,
  'the coach reads her new position');
select results_eq(
  $$select from_block, from_week, to_block, to_week, kind::text, advanced_by from public.week_advances
    where user_id = '00000000-0000-0000-0000-000000002101' and kind = 'coach'$$,
  $$values (2::smallint, 1::smallint, 3::smallint, 2::smallint, 'coach', '00000000-0000-0000-0000-0000000021c0'::uuid)$$,
  'the move is recorded as the coach''s');
select throws_ok(
  $$select public.set_program_position('00000000-0000-0000-0000-00000000e212', 2, 1)$$,
  '22023', null, 'the coach cannot move her to a block that enrollment did not buy');
select throws_ok(
  $$select public.set_program_position('00000000-0000-0000-0000-00000000e211', 1, 5)$$,
  '22023', null, 'weeks are 1-4');

-- No active enrollment: nothing to advance.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000002105", "role": "authenticated"}';
select throws_ok(
  $$select public.advance_week('00000000-0000-0000-0000-00000000a211', 1, 1, '{}', null)$$,
  'P0002', null, 'without an active enrollment there is no week to advance');

-- S8: the release keeps everyone where the calendar had them (the migration's backfill).
reset role;
insert into public.enrollments (user_id, program_id, status, starts_on, source, unlock_offset) values
  ('00000000-0000-0000-0000-000000002104', '00000000-0000-0000-0000-00000000a211', 'active', public.access_today() - 40, 'manual', 0);
select public.seed_program_positions();
select results_eq(
  $$select block_position::integer, week::integer from public.program_positions where user_id = '00000000-0000-0000-0000-000000002104'$$,
  $$values (2, 2)$$,
  'the backfill stores her calendar position (40 days: block 2, week 2)');
select results_eq(
  $$select block_position::integer, week::integer from public.program_positions where user_id = '00000000-0000-0000-0000-000000002101'$$,
  $$values (3, 2)$$,
  'the backfill never overwrites a stored position');
update public.enrollments set unlock_offset = 1 where user_id = '00000000-0000-0000-0000-000000002104';
delete from public.program_positions where user_id = '00000000-0000-0000-0000-000000002104';
select public.seed_program_positions();
select results_eq(
  $$select block_position::integer, week::integer from public.program_positions where user_id = '00000000-0000-0000-0000-000000002104'$$,
  $$values (3, 2)$$,
  'the coach override counts in the backfill');
-- An enrollment that ended before the release seeds nothing: a new purchase starts at block 1.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000002106', 'ended@test.local');
insert into public.enrollments (user_id, program_id, status, starts_on, ends_on, source) values
  ('00000000-0000-0000-0000-000000002106', '00000000-0000-0000-0000-00000000a211', 'expired', public.access_today() - 200, public.access_today() - 100, 'manual');
select public.seed_program_positions();
select is((select count(*)::integer from public.program_positions where user_id = '00000000-0000-0000-0000-000000002106'), 0,
  'an enrollment that is not valid today seeds no position');
insert into public.enrollments (user_id, program_id, status, starts_on, source) values
  ('00000000-0000-0000-0000-000000002106', '00000000-0000-0000-0000-00000000a211', 'active', public.access_today(), 'manual');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000002106", "role": "authenticated"}';
select results_eq(
  $$select block_position, week from public.program_position('00000000-0000-0000-0000-000000002106', '00000000-0000-0000-0000-00000000a211')$$,
  $$values (1, 1)$$,
  'buying again after it starts at block 1, week 1');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000021c0", "role": "authenticated"}';
select throws_ok(
  $$select public.set_program_position((select id from public.enrollments where user_id = '00000000-0000-0000-0000-000000002106' and status = 'expired'), 1, 2)$$,
  '22023', null, 'the coach moves her only within an enrollment valid today');
reset role;
select is(
  (select has_function_privilege('authenticated', 'public.seed_program_positions()', 'execute')),
  false, 'only the migration runs the backfill');

select * from finish();
rollback;
