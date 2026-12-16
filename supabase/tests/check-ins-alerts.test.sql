-- Check-ins and alerts (odd/tasks/e7-check-ins.md T1: S1, S2, S4 and the storage part of S3).
begin;
create extension if not exists pgtap with schema extensions;
select plan(70);

create function pg_temp.rows_changed(stmt text) returns integer language plpgsql as $$
declare n integer;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end;
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000007a01', 'ci-a@test.local', '{}'),
  ('00000000-0000-0000-0000-000000007a02', 'ci-b@test.local', '{}'),
  ('00000000-0000-0000-0000-000000007a03', 'ci-coach@test.local', '{}'),
  ('00000000-0000-0000-0000-000000007a04', 'ci-month@test.local', '{}'),
  ('00000000-0000-0000-0000-000000007a05', 'ci-inactive@test.local', '{}'),
  ('00000000-0000-0000-0000-000000007a06', 'ci-recent@test.local', '{}'),
  ('00000000-0000-0000-0000-000000007a07', 'ci-streak@test.local', '{}'),
  ('00000000-0000-0000-0000-000000007a08', 'ci-gap@test.local', '{}'),
  ('00000000-0000-0000-0000-000000007a09', 'ci-threshold@test.local', '{}'),
  ('00000000-0000-0000-0000-000000007a0b', 'ci-trained@test.local', '{}'),
  ('00000000-0000-0000-0000-000000007a0c', 'ci-pending@test.local', '{}');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-000000007a03';

insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-00000000a701', 'ci-a', 'Check-ins', 'core_sano', 48, true);
insert into public.blocks (id, program_id, position, title) values
  ('00000000-0000-0000-0000-00000000b701', '00000000-0000-0000-0000-00000000a701', 1, 'B1');
insert into public.workout_templates (id, program_id, environment, level, title, cover_weeks) values
  ('00000000-0000-0000-0000-00000000c701', '00000000-0000-0000-0000-00000000a701', 'gym', 'basic', 'R1', 4);
insert into public.workout_days (id, workout_template_id, week_from, week_to, day_index, title) values
  ('00000000-0000-0000-0000-00000000e701', '00000000-0000-0000-0000-00000000c701', 1, 4, 1, 'Day 1');

-- Student A: block 1, week 2 today. B and C: week 1 and week 4.
insert into public.enrollments (id, user_id, program_id, status, starts_on, source) values
  ('00000000-0000-0000-0000-000000027a01', '00000000-0000-0000-0000-000000007a01', '00000000-0000-0000-0000-00000000a701', 'active', public.access_today() - 8, 'manual'),
  ('00000000-0000-0000-0000-000000027a02', '00000000-0000-0000-0000-000000007a02', '00000000-0000-0000-0000-00000000a701', 'active', public.access_today(), 'manual'),
  ('00000000-0000-0000-0000-000000027a04', '00000000-0000-0000-0000-000000007a04', '00000000-0000-0000-0000-00000000a701', 'active', public.access_today() - 21, 'manual'),
  ('00000000-0000-0000-0000-000000027a05', '00000000-0000-0000-0000-000000007a05', '00000000-0000-0000-0000-00000000a701', 'active', public.access_today() - 12, 'manual'),
  ('00000000-0000-0000-0000-000000027a06', '00000000-0000-0000-0000-000000007a06', '00000000-0000-0000-0000-00000000a701', 'active', public.access_today() - 5, 'manual'),
  ('00000000-0000-0000-0000-000000027a07', '00000000-0000-0000-0000-000000007a07', '00000000-0000-0000-0000-00000000a701', 'active', public.access_today() - 20, 'manual'),
  ('00000000-0000-0000-0000-000000027a08', '00000000-0000-0000-0000-000000007a08', '00000000-0000-0000-0000-00000000a701', 'active', public.access_today() - 20, 'manual'),
  ('00000000-0000-0000-0000-000000027a09', '00000000-0000-0000-0000-000000007a09', '00000000-0000-0000-0000-00000000a701', 'active', public.access_today() - 20, 'manual'),
  ('00000000-0000-0000-0000-000000027a0b', '00000000-0000-0000-0000-000000007a0b', '00000000-0000-0000-0000-00000000a701', 'active', public.access_today() - 30, 'manual'),
  ('00000000-0000-0000-0000-000000027a0c', '00000000-0000-0000-0000-000000007a0c', '00000000-0000-0000-0000-00000000a701', 'pending', public.access_today() - 30, 'manual');
-- Where each one is in the program (odd/tasks/e21-week-by-completion.md S2: stored, not the calendar).
insert into public.program_positions (user_id, program_id, block_position, week) values
  ('00000000-0000-0000-0000-000000007a01', '00000000-0000-0000-0000-00000000a701', 1, 2),
  ('00000000-0000-0000-0000-000000007a04', '00000000-0000-0000-0000-00000000a701', 1, 4),
  ('00000000-0000-0000-0000-000000007a05', '00000000-0000-0000-0000-00000000a701', 1, 2),
  ('00000000-0000-0000-0000-000000007a07', '00000000-0000-0000-0000-00000000a701', 1, 3),
  ('00000000-0000-0000-0000-000000007a08', '00000000-0000-0000-0000-00000000a701', 1, 3),
  ('00000000-0000-0000-0000-000000007a09', '00000000-0000-0000-0000-00000000a701', 1, 3),
  ('00000000-0000-0000-0000-000000007a0b', '00000000-0000-0000-0000-00000000a701', 1, 4);
-- A completed session 3 days ago keeps student "trained" active.
insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, completed_at, client_id) values
  ('00000000-0000-0000-0000-000000007a0b', '00000000-0000-0000-0000-000000027a0b', '00000000-0000-0000-0000-00000000e701', 1, 1, 1,
   now() - interval '3 days', '00000000-0000-0000-0000-00000000d701');

-- Cron.
select is(
  (select count(*)::int from cron.job where jobname = 'generate-alerts' and schedule = '0 13 * * *' and command ilike '%generate_alerts()%'),
  1, 'generate_alerts() is scheduled daily at 13:00 UTC (07:00 America/Mexico_City)');

-- Settings.
select is(
  (select (fatigue_threshold, fatigue_weeks, inactive_days)::text from public.alert_settings),
  '(8,2,10)', 'alert_settings starts with fatigue >= 8, 2 weeks, 10 days');
select throws_ok($$insert into public.alert_settings (id) values (true)$$, '23505', null, 'alert_settings is a singleton');
select throws_ok($$update public.alert_settings set fatigue_threshold = 11$$, '23514', null, 'the fatigue threshold is 1-10');

-- Student A: check-ins.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000007a01", "role": "authenticated"}';

select lives_ok(
  $$insert into public.check_ins (id, user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000037a01', '00000000-0000-0000-0000-000000007a01', '00000000-0000-0000-0000-000000027a01', 'week', 1, 2, 5, true, false)$$,
  'a student checks in for the current week of her own active enrollment');
select throws_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000007a01', '00000000-0000-0000-0000-000000027a01', 'week', 1, 1, 5, true, false)$$,
  '42501', null, 'a past week cannot be started');
select throws_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000007a01', '00000000-0000-0000-0000-000000027a01', 'week', 1, 3, 5, true, false)$$,
  '42501', null, 'a future week cannot be started');
select throws_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000007a01', '00000000-0000-0000-0000-000000027a01', 'week', 2, 2, 5, true, false)$$,
  '42501', null, 'another block cannot be started');
select throws_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000007a01', '00000000-0000-0000-0000-000000027a02', 'week', 1, 1, 5, true, false)$$,
  '42501', null, 'not on another student''s enrollment');
select throws_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000007a02', '00000000-0000-0000-0000-000000027a02', 'week', 1, 1, 5, true, false)$$,
  '42501', null, 'not in another student''s name');
select throws_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000007a01', '00000000-0000-0000-0000-000000027a01', 'month', 1, 4, 5, true, false)$$,
  '42501', null, 'the monthly close is for week 4 only');
select is((select count(*)::int from public.check_ins), 1, 'she reads her own check-ins');
select is(
  pg_temp.rows_changed($q$update public.check_ins set fatigue = 6, notes = 'tired' where id = '00000000-0000-0000-0000-000000037a01'$q$),
  1, 'she edits this week''s check-in');
select throws_ok(
  $$update public.check_ins set week = 1 where id = '00000000-0000-0000-0000-000000037a01'$$,
  '42501', null, 'what identifies a check-in never changes');
select throws_ok($$delete from public.check_ins$$, '42501', null, 'a student cannot delete check-ins');

-- A pain check-in creates the alert on save.
select lives_ok(
  $$update public.check_ins set pain = true, pain_zones = array['Lumbar', 'Rodilla'] where id = '00000000-0000-0000-0000-000000037a01'$$,
  'she reports pain with zones');
select is((select count(*)::int from public.alerts), 0, 'a student never reads alerts');
select is((select count(*)::int from public.alert_settings), 0, 'a student does not read alert settings');
reset role;

-- The week moves on (she pressed "next week"): the old check-in is locked.
update public.program_positions set week = 3 where user_id = '00000000-0000-0000-0000-000000007a01';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000007a01", "role": "authenticated"}';
select is(
  pg_temp.rows_changed($q$update public.check_ins set fatigue = 9 where id = '00000000-0000-0000-0000-000000037a01'$q$),
  0, 'last week''s check-in is no longer editable');
reset role;
update public.enrollments set starts_on = public.access_today() - 8 where id = '00000000-0000-0000-0000-000000027a01';

-- Student B.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000007a02", "role": "authenticated"}';
select is((select count(*)::int from public.check_ins), 0, 'another student does not read them');
select is(
  pg_temp.rows_changed($q$update public.check_ins set fatigue = 1$q$),
  0, 'nor edit them');
reset role;

-- Student C (week 4): monthly close.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000007a04", "role": "authenticated"}';
select lives_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000007a04', '00000000-0000-0000-0000-000000027a04', 'month', 1, 4, 4, true, false)$$,
  'the monthly close is the same form at week 4');
select lives_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000007a04', '00000000-0000-0000-0000-000000027a04', 'week', 1, 4, 4, true, false)$$,
  'and the weekly one of week 4 is a separate row');
reset role;

-- Anonymous.
set local role anon;
select throws_ok($$select * from public.check_ins$$, '42501', null, 'anon does not read check-ins');
select throws_ok($$select * from public.alerts$$, '42501', null, 'anon does not read alerts');
reset role;

-- Table rules (as owner, bypassing RLS).
select throws_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000007a04', '00000000-0000-0000-0000-000000027a04', 'week', 1, 4, 3, true, false)$$,
  '23505', null, 'one check-in per enrollment, scope, block and week');
select throws_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000007a04', '00000000-0000-0000-0000-000000027a04', 'month', 1, 2, 3, true, false)$$,
  '23514', null, 'a monthly check-in is week 4');
select throws_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000007a04', '00000000-0000-0000-0000-000000027a04', 'week', 2, 1, 11, true, false)$$,
  '23514', null, 'fatigue is 1-10');
select throws_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000007a04', '00000000-0000-0000-0000-000000027a04', 'week', 2, 1, null, true, false)$$,
  '23502', null, 'fatigue is required');
select throws_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000007a04', '00000000-0000-0000-0000-000000027a04', 'week', 2, 1, 5, null, false)$$,
  '23502', null, 'progress is required');
select throws_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000007a04', '00000000-0000-0000-0000-000000027a04', 'week', 2, 1, 5, true, null)$$,
  '23502', null, 'pain is required');
select throws_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain)
    values ('00000000-0000-0000-0000-000000007a04', '00000000-0000-0000-0000-000000027a04', 'week', 2, 1, 5, true, true)$$,
  '23514', null, 'pain needs at least one zone');
select throws_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain, pain_zones)
    values ('00000000-0000-0000-0000-000000007a04', '00000000-0000-0000-0000-000000027a04', 'week', 2, 1, 5, true, false, array['Lumbar'])$$,
  '23514', null, 'no zones without pain');
select throws_ok(
  $$insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain, pain_zones)
    values ('00000000-0000-0000-0000-000000007a04', '00000000-0000-0000-0000-000000027a04', 'week', 2, 1, 5, true, true, array['Codo'])$$,
  '23514', null, 'zones come from the fixed list');

-- Pain alert (created by the trigger when A reported pain).
select is(
  (select (kind, status, check_in_id, payload -> 'pain_zones')::text from public.alerts where user_id = '00000000-0000-0000-0000-000000007a01' and kind = 'pain_reported'),
  '(pain_reported,open,00000000-0000-0000-0000-000000037a01,"[""Lumbar"", ""Rodilla""]")',
  'a pain check-in creates its alert on save, with the check-in and zones');
-- A second pain check-in while one is open keeps a single open alert.
insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain, pain_zones) values
  ('00000000-0000-0000-0000-000000007a01', '00000000-0000-0000-0000-000000027a01', 'week', 1, 1, 6, true, true, array['Cuello']);
select is((select count(*)::int from public.alerts where user_id = '00000000-0000-0000-0000-000000007a01' and kind = 'pain_reported'), 1,
  'one open alert per student and kind (the second pain check-in adds none)');
select throws_ok(
  $$insert into public.alerts (user_id, kind) values ('00000000-0000-0000-0000-000000007a01', 'pain_reported')$$,
  '23505', null, 'the unique index refuses a second open alert');

-- Fatigue streak: 07 streak (weeks 2-3 high), 08 gap (weeks 1 and 3), 09 threshold (7 then 9).
insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain) values
  ('00000000-0000-0000-0000-000000007a07', '00000000-0000-0000-0000-000000027a07', 'week', 1, 3, 9, true, false),
  ('00000000-0000-0000-0000-000000007a07', '00000000-0000-0000-0000-000000027a07', 'week', 1, 2, 8, true, false),
  ('00000000-0000-0000-0000-000000007a08', '00000000-0000-0000-0000-000000027a08', 'week', 1, 1, 9, true, false),
  ('00000000-0000-0000-0000-000000007a08', '00000000-0000-0000-0000-000000027a08', 'week', 1, 3, 9, true, false),
  ('00000000-0000-0000-0000-000000007a09', '00000000-0000-0000-0000-000000027a09', 'week', 1, 1, 7, true, false),
  ('00000000-0000-0000-0000-000000007a09', '00000000-0000-0000-0000-000000027a09', 'week', 1, 2, 9, true, false);

select cmp_ok(public.generate_alerts(), '>=', 2, 'generate_alerts() returns how many alerts it created or resolved');
select is(
  (select (status, payload ->> 'weeks', check_in_id = (select id from public.check_ins where enrollment_id = '00000000-0000-0000-0000-000000027a07' and week = 3))::text
     from public.alerts where user_id = '00000000-0000-0000-0000-000000007a07' and kind = 'high_fatigue_streak'),
  '(open,2,t)', 'fatigue >= 8 in 2 consecutive weekly check-ins raises the streak alert');
select is((select count(*)::int from public.alerts where user_id = '00000000-0000-0000-0000-000000007a08' and kind = 'high_fatigue_streak'), 0,
  'weeks that are not consecutive do not count');
select is((select count(*)::int from public.alerts where user_id = '00000000-0000-0000-0000-000000007a09' and kind = 'high_fatigue_streak'), 0,
  'a check-in under the threshold breaks the streak');

-- Inactivity (default 10 days): 05 started 12 days ago and never trained.
select is((select status::text from public.alerts where user_id = '00000000-0000-0000-0000-000000007a05' and kind = 'inactive'), 'open',
  '10 days without a completed session (counted from the start) raise the inactive alert');
select is((select (payload ->> 'days')::int from public.alerts where user_id = '00000000-0000-0000-0000-000000007a05' and kind = 'inactive'), 12,
  'the payload keeps the days without training');
select is((select count(*)::int from public.alerts where user_id in
  ('00000000-0000-0000-0000-000000007a06', '00000000-0000-0000-0000-000000007a0b', '00000000-0000-0000-0000-000000007a0c') and kind = 'inactive'), 0,
  'no alert for a recent start, a recent session, or a non-active enrollment');

-- Idempotent.
select is(public.generate_alerts(), 0, 'running it again changes nothing');
select is((select count(*)::int from public.alerts where user_id in
  ('00000000-0000-0000-0000-000000007a07', '00000000-0000-0000-0000-000000007a05') and kind in ('high_fatigue_streak', 'inactive')), 3,
  'and adds no duplicate (07: streak and inactive, 05: inactive)');

-- Thresholds come from alert_settings.
update public.alert_settings set fatigue_threshold = 7;
select public.generate_alerts();
select is((select count(*)::int from public.alerts where user_id = '00000000-0000-0000-0000-000000007a09' and kind = 'high_fatigue_streak'), 1,
  'the fatigue threshold is editable');
update public.alert_settings set fatigue_threshold = 8, fatigue_weeks = 3;
insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain) values
  ('00000000-0000-0000-0000-000000007a08', '00000000-0000-0000-0000-000000027a08', 'week', 1, 2, 9, true, false);
select public.generate_alerts();
select is((select count(*)::int from public.alerts where user_id = '00000000-0000-0000-0000-000000007a08' and kind = 'high_fatigue_streak'), 1,
  'the number of weeks is editable (three consecutive weeks now exist)');
update public.alert_settings set fatigue_weeks = 2, inactive_days = 3;
select public.generate_alerts();
select is((select count(*)::int from public.alerts where user_id = '00000000-0000-0000-0000-000000007a06' and kind = 'inactive'), 1,
  'the inactivity days are editable');
update public.alert_settings set inactive_days = 10;

-- Auto-resolve: she trains again.
insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, completed_at, client_id) values
  ('00000000-0000-0000-0000-000000007a05', '00000000-0000-0000-0000-000000027a05', '00000000-0000-0000-0000-00000000e701', 1, 2, 1,
   now() + interval '1 minute', '00000000-0000-0000-0000-00000000d702');
select public.generate_alerts();
select is(
  (select (status, resolved_at is not null, resolved_by is null)::text from public.alerts where user_id = '00000000-0000-0000-0000-000000007a05' and kind = 'inactive'),
  '(resolved,t,t)', 'the inactive alert resolves itself when she trains again');
select is(
  (select count(*)::int from public.alerts where user_id = '00000000-0000-0000-0000-000000007a05' and kind = 'inactive'), 1,
  'and is not reopened for the same gap');

-- The coach resolves an inactive alert by hand (06 is on vacation) while she still has not trained:
-- the daily job does not reopen it for the same gap.
update public.alerts set status = 'resolved', resolved_at = now(), note = 'On vacation'
  where user_id = '00000000-0000-0000-0000-000000007a06' and kind = 'inactive';
update public.alert_settings set inactive_days = 3;
select public.generate_alerts();
select is(
  (select count(*)::int from public.alerts where user_id = '00000000-0000-0000-0000-000000007a06' and kind = 'inactive' and status <> 'resolved'),
  0, 'an inactive alert the coach resolved is not reopened for the same gap');
update public.alert_settings set inactive_days = 10;

-- A resolved pain alert is not reopened by the daily catch-up. Timestamps are backdated in
-- chronological order because now() is frozen inside the test transaction.
-- Scenario 1: a second pain check-in arrives while the first alert is open; she resolves it.
insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain, pain_zones) values
  ('00000000-0000-0000-0000-000000007a0b', '00000000-0000-0000-0000-000000027a0b', 'week', 1, 1, 5, true, true, array['Lumbar']),
  ('00000000-0000-0000-0000-000000007a0b', '00000000-0000-0000-0000-000000027a0b', 'week', 1, 2, 5, true, true, array['Lumbar']);
update public.check_ins set created_at = now() - interval '3 hours'
  where user_id = '00000000-0000-0000-0000-000000007a0b';
update public.alerts set created_at = now() - interval '2 hours', status = 'resolved', resolved_at = now() - interval '1 hour', note = 'done'
  where user_id = '00000000-0000-0000-0000-000000007a0b' and kind = 'pain_reported';
select public.generate_alerts();
select is(
  (select count(*)::int from public.alerts where user_id = '00000000-0000-0000-0000-000000007a0b' and kind = 'pain_reported' and status <> 'resolved'),
  0, 'a pain check-in that arrived while the alert was open does not reopen it once resolved');
-- Scenario 2: she resolves the alert, then edits only her notes.
insert into public.check_ins (user_id, enrollment_id, scope, block_position, week, fatigue, progressed, pain, pain_zones) values
  ('00000000-0000-0000-0000-000000007a06', '00000000-0000-0000-0000-000000027a06', 'week', 1, 1, 5, true, true, array['Cadera']);
update public.check_ins set created_at = now() - interval '3 hours' where user_id = '00000000-0000-0000-0000-000000007a06';
update public.alerts set created_at = now() - interval '2 hours', status = 'resolved', resolved_at = now() - interval '1 hour', note = 'done'
  where user_id = '00000000-0000-0000-0000-000000007a06' and kind = 'pain_reported';
update public.check_ins set notes = 'a note' where user_id = '00000000-0000-0000-0000-000000007a06';
select public.generate_alerts();
select is(
  (select count(*)::int from public.alerts where user_id = '00000000-0000-0000-0000-000000007a06' and kind = 'pain_reported' and status <> 'resolved'),
  0, 'editing only the notes of a resolved pain check-in does not reopen its alert');

-- Coach actions.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000007a03", "role": "authenticated"}';
select cmp_ok((select count(*)::int from public.alerts), '>=', 4, 'staff read all alerts');
select cmp_ok((select count(*)::int from public.check_ins), '>=', 7, 'staff read all check-ins');
select is(
  (select (status, acknowledged_by = '00000000-0000-0000-0000-000000007a03', acknowledged_at is not null)::text
     from public.acknowledge_alert((select id from public.alerts where user_id = '00000000-0000-0000-0000-000000007a01' and kind = 'pain_reported'))),
  '(acknowledged,t,t)', 'staff mark an alert reviewed');
select throws_ok(
  $$insert into public.alerts (user_id, kind) values ('00000000-0000-0000-0000-000000007a01', 'pain_reported')$$,
  '42501', null, 'staff do not insert alerts directly');
select throws_ok(
  $$update public.alerts set status = 'resolved'$$, '42501', null, 'staff change alerts only through the functions');
select throws_ok(
  $$select public.resolve_alert((select id from public.alerts where user_id = '00000000-0000-0000-0000-000000007a01' and kind = 'pain_reported'), '  ')$$,
  '22023', null, 'resolving needs a note');
select is(
  (select (status, resolved_by = '00000000-0000-0000-0000-000000007a03', resolved_at is not null, note)::text
     from public.resolve_alert((select id from public.alerts where user_id = '00000000-0000-0000-0000-000000007a01' and kind = 'pain_reported'), 'Called her')),
  '(resolved,t,t,"Called her")', 'staff resolve an alert with a note');
select is((select count(*)::int from public.alert_settings where fatigue_threshold = 8), 1, 'staff read the settings');
select is(
  pg_temp.rows_changed($q$update public.alert_settings set inactive_days = 12$q$),
  1, 'staff edit the settings');
reset role;

-- A resolved alert frees the slot.
select lives_ok(
  $$insert into public.alerts (user_id, kind) values ('00000000-0000-0000-0000-000000007a01', 'pain_reported')$$,
  'once resolved, a new alert of that kind may open');
select throws_ok(
  $$insert into public.alerts (user_id, kind, status) values ('00000000-0000-0000-0000-000000007a01', 'pain_reported', 'acknowledged')$$,
  '23505', null, 'an acknowledged alert still counts as open');

-- Students cannot act on alerts or settings.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000007a01", "role": "authenticated"}';
select throws_ok(
  $$select public.acknowledge_alert((select id from public.alerts limit 1))$$, '42501', null, 'a student cannot acknowledge');
select throws_ok(
  $$select public.resolve_alert('00000000-0000-0000-0000-000000000000', 'x')$$, '42501', null, 'a student cannot resolve');
select throws_ok($$select public.generate_alerts()$$, '42501', null, 'a student cannot run generate_alerts()');
select is(
  pg_temp.rows_changed($q$update public.alert_settings set inactive_days = 1$q$),
  0, 'a student cannot edit the settings');
reset role;
set local role anon;
select throws_ok($$select public.generate_alerts()$$, '42501', null, 'anon cannot run generate_alerts()');
reset role;

select * from finish();
rollback;
