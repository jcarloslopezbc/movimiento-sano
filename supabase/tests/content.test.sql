-- Content model, enrollments and drip (docs/technical-spec.md §4.1, §4.2, §4.4, §5.2;
-- odd/tasks/e2-content.md S1-S4).
begin;
create extension if not exists pgtap with schema extensions;
select plan(69);

-- Fixtures (as postgres). Students: s1 active in P (on block 2, so blocks 1-2), s2 expired,
-- s3 never enrolled, s4 active status but past its end date, s5 active in P from today.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000101', 's1@test.local'),
  ('00000000-0000-0000-0000-000000000102', 's2@test.local'),
  ('00000000-0000-0000-0000-000000000103', 's3@test.local'),
  ('00000000-0000-0000-0000-000000000104', 's4@test.local'),
  ('00000000-0000-0000-0000-000000000105', 's5@test.local'),
  ('00000000-0000-0000-0000-0000000001c0', 'coach@test.local'),
  ('00000000-0000-0000-0000-0000000001ad', 'admin@test.local');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-0000000001c0';
update public.profiles set role = 'admin' where user_id = '00000000-0000-0000-0000-0000000001ad';

insert into public.videos (id, provider, provider_id, library_id, title, duration_seconds) values
  ('00000000-0000-0000-0000-00000000e001', 'bunny', 'guid-1', 'lib-1', 'Hip hinge', 95);
insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-00000000a001', 'content-test-annual', 'Guía anual', 'annual_guide', 48, true),
  ('00000000-0000-0000-0000-00000000a002', 'content-test-core', 'Core sano', 'core_sano', 8, false);
insert into public.blocks (id, program_id, position, title, rpe_min, rpe_max, rir_target, progression_rule) values
  ('00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000a001', 1, 'Block 1', 6, 7, 3, 'technique_first'),
  ('00000000-0000-0000-0000-00000000b002', '00000000-0000-0000-0000-00000000a001', 2, 'Block 2', 6, 7, 3, 'technique_first'),
  ('00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000a001', 3, 'Block 3', 7, 8, 2, 'weekly_wave'),
  ('00000000-0000-0000-0000-00000000b012', '00000000-0000-0000-0000-00000000a001', 12, 'Block 12', 6, 7, 3, 'deload'),
  ('00000000-0000-0000-0000-00000000b101', '00000000-0000-0000-0000-00000000a002', 1, 'Core 1', 5, 6, 4, 'single_variable');
insert into public.weeks (block_id, position, focus_md) values
  ('00000000-0000-0000-0000-00000000b001', 1, 'Control'),
  ('00000000-0000-0000-0000-00000000b003', 3, 'Add 2–5% load');
insert into public.workout_templates (id, program_id, environment, level, title, cover_weeks) values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000a001', 'gym', 'basic', 'Gym A', 8),
  ('00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-00000000a001', 'gym', 'basic', 'Gym B', 4);
insert into public.workout_days (id, workout_template_id, week_from, week_to, day_index, title, video_id) values
  ('00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000c001', 1, 4, 1, 'Lower body', '00000000-0000-0000-0000-00000000e001'),
  ('00000000-0000-0000-0000-00000000d002', '00000000-0000-0000-0000-00000000c001', 5, 8, 1, 'Lower body II', null),
  ('00000000-0000-0000-0000-00000000d003', '00000000-0000-0000-0000-00000000c002', 1, 4, 1, 'Upper body', null);
insert into public.block_templates (block_id, workout_template_id, week_offset) values
  ('00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000c001', 0),
  ('00000000-0000-0000-0000-00000000b002', '00000000-0000-0000-0000-00000000c001', 4),
  ('00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-00000000c002', 0);
insert into public.exercises (id, name, demo_video_id, muscle_groups, equipment) values
  ('00000000-0000-0000-0000-00000000f001', 'Romanian deadlift', '00000000-0000-0000-0000-00000000e001', '{hamstrings,glutes}', '{barbell}');
insert into public.day_exercises (id, workout_day_id, position, exercise_id, sets_scheme, rest_seconds, intensity_type, intensity_value, goal_tag) values
  ('00000000-0000-0000-0000-0000000de001', '00000000-0000-0000-0000-00000000d001', 1, '00000000-0000-0000-0000-00000000f001', '[{"reps":10,"count":3}]', 90, 'rpe', 7, 'strength'),
  ('00000000-0000-0000-0000-0000000de003', '00000000-0000-0000-0000-00000000d003', 1, '00000000-0000-0000-0000-00000000f001', '[{"reps":12,"count":3}]', 60, 'rir', 2, 'hypertrophy');
insert into public.library_items (video_id, level, body_zones, conditions) values
  ('00000000-0000-0000-0000-00000000e001', 'basic', '{hips}', '{}');
insert into public.enrollments (user_id, program_id, status, starts_on, ends_on, source) values
  ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-00000000a001', 'active', (now() at time zone 'America/Mexico_City')::date - 30, (now() at time zone 'America/Mexico_City')::date + 300, 'manual'),
  ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-00000000a002', 'active', (now() at time zone 'America/Mexico_City')::date - 30, null, 'manual'),
  ('00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-00000000a001', 'expired', (now() at time zone 'America/Mexico_City')::date - 30, null, 'stripe'),
  ('00000000-0000-0000-0000-000000000104', '00000000-0000-0000-0000-00000000a001', 'active', (now() at time zone 'America/Mexico_City')::date - 400, (now() at time zone 'America/Mexico_City')::date - 1, 'stripe'),
  ('00000000-0000-0000-0000-000000000105', '00000000-0000-0000-0000-00000000a001', 'active', (now() at time zone 'America/Mexico_City')::date, null, 'manual');
-- s1 reached block 2 of P (odd/tasks/e21-week-by-completion.md S2: stored, not the calendar).
insert into public.program_positions (user_id, program_id, block_position, week) values
  ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-00000000a001', 2, 1);

-- S1: the content tables exist.
select has_table('public', t, 'table ' || t || ' exists') from unnest(array[
  'programs', 'blocks', 'weeks', 'workout_templates', 'workout_days', 'exercises',
  'day_exercises', 'block_templates', 'videos', 'library_items', 'library_categories', 'library_item_categories', 'exercise_library_categories', 'enrollments']) as t;

-- S1: ranges from the spec are enforced.
select throws_ok(
  $$insert into public.blocks (program_id, position, title) values ('00000000-0000-0000-0000-00000000a001', 0, 'x')$$,
  '23514', null, 'block position starts at 1');
select throws_ok(
  $$insert into public.weeks (block_id, position) values ('00000000-0000-0000-0000-00000000b001', 5)$$,
  '23514', null, 'week position is 1-4');
select throws_ok(
  $$insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title) values ('00000000-0000-0000-0000-00000000c001', 1, 4, 6, 'x')$$,
  '23514', null, 'day index is 1-5');
select throws_ok(
  $$insert into public.workout_days (workout_template_id, week_from, week_to, day_index, title) values ('00000000-0000-0000-0000-00000000c001', 5, 4, 1, 'x')$$,
  '23514', null, 'week_from is not after week_to');
select throws_ok(
  $$insert into public.blocks (program_id, position, title, rpe_min, rpe_max) values ('00000000-0000-0000-0000-00000000a002', 2, 'x', 9, 7)$$,
  '23514', null, 'rpe_min is not above rpe_max');
select throws_ok(
  $$insert into public.day_exercises (workout_day_id, position, exercise_id, sets_scheme) values ('00000000-0000-0000-0000-00000000d002', 1, '00000000-0000-0000-0000-00000000f001', '{"reps":10}')$$,
  '23514', null, 'sets_scheme is a JSON array');

-- S1: updated_at is maintained by the database.
update public.programs set title = 'Guía anual 2027', updated_at = '2000-01-01'
where id = '00000000-0000-0000-0000-00000000a001';
select is(
  (select updated_at from public.programs where id = '00000000-0000-0000-0000-00000000a001'),
  now(), 'updated_at is set on every update');

-- S3: current block from the start date (§5.2), shifted by the coach override.
select is(public.enrollment_current_block(current_date - 30, 0, current_date), 2, 'day 30 is block 2');
select is(public.enrollment_current_block(current_date - 27, 0, current_date), 1, 'day 27 is still block 1');
select is(public.enrollment_current_block(current_date - 28, 0, current_date), 2, 'day 28 starts block 2');
select is(public.enrollment_current_block(current_date - 1000, 0, current_date), 36, 'the current block is not capped at 12 (callers bound it by the program''s blocks)');
select is(public.enrollment_current_block(current_date - 30, 1, current_date), 3, 'unlock_offset moves the current block');
select is(public.enrollment_current_block(current_date, 11, current_date), 12, 'the override adds to the current block');
select is(public.enrollment_current_block(current_date + 1, 0, current_date), 0, 'an enrollment starting tomorrow has no block yet');
select is(public.enrollment_current_block(current_date + 365, 0, current_date), 0, 'an enrollment starting next year has no block yet');

-- S3 (L7): "today" for access is always Mexico City, whatever time zone the student picks.
update public.profiles set timezone = 'Pacific/Kiritimati' where user_id = '00000000-0000-0000-0000-000000000101';
update public.profiles set timezone = 'Pacific/Pago_Pago' where user_id = '00000000-0000-0000-0000-000000000105';
select is(public.access_today(), (now() at time zone 'America/Mexico_City')::date, 'access dates use Mexico City time');
select ok(
  not exists (select 1 from pg_catalog.pg_proc where proname = 'user_today' and pronamespace = 'public'::regnamespace),
  'no access check reads the student time zone');

-- S1: positions can be swapped inside one transaction (drag-and-drop ordering), duplicates cannot stay.
update public.blocks set position = 2 where id = '00000000-0000-0000-0000-00000000b001';
update public.blocks set position = 1 where id = '00000000-0000-0000-0000-00000000b002';
select lives_ok('set constraints all immediate', 'two blocks swap positions in one transaction');
set constraints all deferred;
update public.blocks set position = 1 where id = '00000000-0000-0000-0000-00000000b001';
select throws_ok('set constraints all immediate', '23505', null, 'two blocks cannot keep the same position');
update public.blocks set position = 2 where id = '00000000-0000-0000-0000-00000000b002';
set constraints all deferred;

-- S3: an active student reads published content up to the current block.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000101", "role": "authenticated"}';
select is((select count(*)::int from public.programs), 1, 'a student sees only the published program they are enrolled in');
select is((select count(*)::int from public.blocks), 2, 'a student on block 2 sees blocks 1 and 2 of published programs');
select ok(not public.block_unlocked('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-00000000b003'), 'block 3 is locked on block 2');
select ok(public.block_unlocked('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-00000000b002'), 'block 2 is unlocked on block 2');
select is((select count(*)::int from public.weeks), 1, 'weeks of locked blocks are hidden');
select results_eq($$select title from public.workout_templates order by title$$, $$values ('Gym A')$$, 'only routines that an unlocked block uses are visible (Gym B is on locked block 3)');
select set_eq(
  'select id from public.workout_days',
  $$values ('00000000-0000-0000-0000-00000000d001'::uuid), ('00000000-0000-0000-0000-00000000d002'::uuid)$$,
  'only days in weeks mapped to unlocked blocks are visible');
select is((select count(*)::int from public.day_exercises), 1, 'exercises of hidden days are hidden');
select is((select count(*)::int from public.block_templates), 2, 'mappings of locked blocks are hidden');
-- Scoped to the fixtures: e2e runs leave their own exercises and videos on a local database.
select is((select count(*)::int from public.exercises where id = '00000000-0000-0000-0000-00000000f001'), 1, 'the exercise catalog is visible with an active enrollment');
select is((select count(*)::int from public.videos where id = '00000000-0000-0000-0000-00000000e001'), 1, 'videos are visible with an active enrollment');
select is((select count(*)::int from public.library_items where video_id = '00000000-0000-0000-0000-00000000e001'), 1, 'the library is visible with an active enrollment');
select is((select count(*)::int from public.enrollments), 2, 'a student sees only their own enrollments');
select ok(not public.block_unlocked('00000000-0000-0000-0000-000000000105', '00000000-0000-0000-0000-00000000b001'), 'a student cannot probe another student''s access');

-- S3: students never write content or enrollments.
select throws_ok(
  $$insert into public.programs (slug, title, kind, duration_weeks) values ('x', 'x', 'core_sano', 8)$$,
  '42501', null, 'a student cannot create content');
with changed as (update public.blocks set title = 'x' returning 1)
select is(count(*)::int, 0, 'a student cannot edit content') from changed;
with removed as (delete from public.day_exercises returning 1)
select is(count(*)::int, 0, 'a student cannot delete content') from removed;
select throws_ok(
  $$insert into public.enrollments (user_id, program_id, status, starts_on, source) values ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-00000000a002', 'active', current_date, 'manual')$$,
  '42501', null, 'a student cannot enroll themselves');
with changed as (update public.enrollments set unlock_offset = 11 returning 1)
select is(count(*)::int, 0, 'a student cannot change their own enrollment') from changed;
reset role;

-- S3: no active enrollment, no content.
update public.enrollments set status = 'paused' where user_id = '00000000-0000-0000-0000-000000000105';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000105", "role": "authenticated"}';
select is((select count(*)::int from public.blocks), 0, 'a paused enrollment shows no blocks');
reset role;
update public.enrollments set status = 'pending' where user_id = '00000000-0000-0000-0000-000000000105';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000105", "role": "authenticated"}';
select is((select count(*)::int from public.blocks), 0, 'a pending enrollment shows no blocks');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000102", "role": "authenticated"}';
select is((select count(*)::int from public.blocks), 0, 'an expired enrollment shows no blocks');
select is((select count(*)::int from public.exercises), 0, 'an expired enrollment shows no exercises');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000104", "role": "authenticated"}';
select is((select count(*)::int from public.blocks), 0, 'an enrollment past its end date shows no blocks');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000103", "role": "authenticated"}';
select is((select count(*)::int from public.programs), 0, 'a user without enrollment sees no programs');
select is((select count(*)::int from public.library_items), 0, 'a user without enrollment sees no library');
reset role;

-- S3: coach and admin read and write everything.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000001c0", "role": "authenticated"}';
-- Counted within the fixtures: other rows (e.g. left by e2e runs on a local database) do not matter.
select is((select count(*)::int from public.programs
  where id in ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000a002')), 2,
  'a coach sees unpublished programs');
select is((select count(*)::int from public.blocks
  where program_id in ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000a002')), 5,
  'a coach sees every block');
select lives_ok(
  $$insert into public.blocks (program_id, position, title) values ('00000000-0000-0000-0000-00000000a002', 2, 'Core 2')$$,
  'a coach creates content');
select is(
  (select block_position from public.set_program_position(
    (select id from public.enrollments where user_id = '00000000-0000-0000-0000-000000000101' and program_id = '00000000-0000-0000-0000-00000000a001'), 3, 1)),
  3, 'a coach moves a student to block 3');
select ok(public.block_unlocked('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-00000000b003'), 'staff can check a student''s access');
select lives_ok(
  $$insert into public.enrollments (user_id, program_id, status, starts_on, source) values ('00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-00000000a001', 'active', current_date, 'manual')$$,
  'a coach grants an enrollment manually');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000101", "role": "authenticated"}';
select is((select count(*)::int from public.blocks), 3, 'the coach selector unlocks block 3 at once');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000001ad", "role": "authenticated"}';
with removed as (delete from public.day_exercises where id = '00000000-0000-0000-0000-0000000de003' returning 1)
select is(count(*)::int, 1, 'an admin deletes content') from removed;
reset role;

-- S3: no anonymous access.
set local role anon;
select throws_ok('select count(*) from public.programs', '42501', null, 'anon cannot read content');
select throws_ok(
  $$select public.block_unlocked('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-00000000b001')$$,
  '42501', null, 'anon cannot call block_unlocked');
reset role;

select * from finish();
rollback;
