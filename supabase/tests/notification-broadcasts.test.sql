-- Dashboard broadcasts (odd/tasks/push-notifications.md T9a: S3): the table keeps the composer's
-- limits, staff read and insert their own rows (students see nothing), nobody edits from a
-- client, every audience kind resolves the right users (deduped), a malformed audience raises
-- 22023, the service role marks a broadcast sent, and cancel_broadcast flips only scheduled rows
-- and only for staff.
begin;
create extension if not exists pgtap with schema extensions;
select plan(47);

-- Students u1..u6, one coach. Profiles are created by the auth.users trigger.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000b101', 'bc-u1@test.local', '{}'),
  ('00000000-0000-0000-0000-00000000b102', 'bc-u2@test.local', '{}'),
  ('00000000-0000-0000-0000-00000000b103', 'bc-u3@test.local', '{}'),
  ('00000000-0000-0000-0000-00000000b104', 'bc-u4@test.local', '{}'),
  ('00000000-0000-0000-0000-00000000b105', 'bc-u5@test.local', '{}'),
  ('00000000-0000-0000-0000-00000000b106', 'bc-u6@test.local', '{}'),
  ('00000000-0000-0000-0000-00000000bc01', 'bc-coach@test.local', '{}');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-00000000bc01';

-- Two programs and their routine-day chain, for the program and inactive audiences.
insert into public.programs (id, slug, title, duration_weeks, is_published, months_per_period, weeks_per_block, access_mode) values
  ('00000000-0000-0000-0000-00000000ba51', 'broadcast-p1', 'Fuerza', 4, true, 1, 4, 'months'),
  ('00000000-0000-0000-0000-00000000ba52', 'broadcast-p2', 'Movilidad', 4, true, 1, 4, 'months');
insert into public.workout_templates (id, program_id, environment, level, title, cover_weeks) values
  ('00000000-0000-0000-0000-00000000bb11', '00000000-0000-0000-0000-00000000ba51', 'gym', 'basic', 'R1', 4);
insert into public.workout_days (id, workout_template_id, week_from, week_to, day_index, title) values
  ('00000000-0000-0000-0000-00000000be11', '00000000-0000-0000-0000-00000000bb11', 1, 4, 1, 'día 1'),
  ('00000000-0000-0000-0000-00000000be12', '00000000-0000-0000-0000-00000000bb11', 1, 4, 2, 'día 2');

-- u1: started, trains. u2: starts tomorrow (not_started). u3: started and finished (finished; the
-- row keeps status active — that is how the schema records a finished progress enrollment).
-- u4: started, never trained. u5: enrolled in program 2 only. u6: student with no enrollments.
insert into public.enrollments (id, user_id, program_id, status, starts_on, finished_on, source) values
  ('00000000-0000-0000-0000-00000000bd11', '00000000-0000-0000-0000-00000000b101', '00000000-0000-0000-0000-00000000ba51', 'active', public.access_today(), null, 'manual'),
  ('00000000-0000-0000-0000-00000000bd12', '00000000-0000-0000-0000-00000000b102', '00000000-0000-0000-0000-00000000ba51', 'active', public.access_today() + 1, null, 'manual'),
  ('00000000-0000-0000-0000-00000000bd13', '00000000-0000-0000-0000-00000000b103', '00000000-0000-0000-0000-00000000ba51', 'active', public.access_today() - 30, public.access_today() - 2, 'manual'),
  ('00000000-0000-0000-0000-00000000bd14', '00000000-0000-0000-0000-00000000b104', '00000000-0000-0000-0000-00000000ba51', 'active', public.access_today(), null, 'manual'),
  ('00000000-0000-0000-0000-00000000bd15', '00000000-0000-0000-0000-00000000b105', '00000000-0000-0000-0000-00000000ba52', 'active', public.access_today(), null, 'manual'),
  -- A duplicate active enrollment of the same program for u1: the audiences must dedup her.
  ('00000000-0000-0000-0000-00000000bd16', '00000000-0000-0000-0000-00000000b101', '00000000-0000-0000-0000-00000000ba51', 'active', public.access_today() - 10, null, 'manual');

-- u1 trained yesterday (inside 7 days), u2 trained 9 days ago (outside 7, inside 10).
insert into public.workout_sessions (user_id, enrollment_id, workout_day_id, block_position, week, day_index, client_id, completed_at)
values
  ('00000000-0000-0000-0000-00000000b101', '00000000-0000-0000-0000-00000000bd11', '00000000-0000-0000-0000-00000000be11', 1, 1, 1, '00000000-0000-0000-0000-00000000b611', now() - interval '1 day'),
  ('00000000-0000-0000-0000-00000000b102', '00000000-0000-0000-0000-00000000bd12', '00000000-0000-0000-0000-00000000be12', 1, 1, 2, '00000000-0000-0000-0000-00000000b612', now() - interval '9 days');

-- u1 and u4 hold active memberships; u1's expires in 3 days, u4's in 20.
insert into public.membership_plans (id, title) values
  ('00000000-0000-0000-0000-00000000bf11', 'Membresía mensual');
insert into public.memberships (user_id, plan_id, period, payment_type, status, starts_on, ends_on) values
  ('00000000-0000-0000-0000-00000000b101', '00000000-0000-0000-0000-00000000bf11', 'monthly', 'transfer', 'active', public.access_today() - 10, public.access_today() + 3),
  ('00000000-0000-0000-0000-00000000b104', '00000000-0000-0000-0000-00000000bf11', 'monthly', 'transfer', 'active', public.access_today() - 10, public.access_today() + 20);

-- § Table constraints.
select lives_ok(
  $$insert into public.notification_broadcasts (title, body, url, audience, created_by)
    values ('Título', 'Cuerpo', '/app/avisos', '{"kind":"all"}'::jsonb, '00000000-0000-0000-0000-00000000bc01')$$,
  'a valid broadcast row inserts');
select throws_ok(
  $$insert into public.notification_broadcasts (title, body, url, audience, created_by)
    values (repeat('a', 61), 'Cuerpo', '/app/avisos', '{"kind":"all"}'::jsonb, '00000000-0000-0000-0000-00000000bc01')$$,
  '23514', null, 'a title longer than 60 characters is refused');
select throws_ok(
  $$insert into public.notification_broadcasts (title, body, url, audience, created_by)
    values ('Título', repeat('b', 161), '/app/avisos', '{"kind":"all"}'::jsonb, '00000000-0000-0000-0000-00000000bc01')$$,
  '23514', null, 'a body longer than 160 characters is refused');
select throws_ok(
  $$insert into public.notification_broadcasts (title, body, url, audience, created_by)
    values ('Título', 'Cuerpo', '/admin/pagos', '{"kind":"all"}'::jsonb, '00000000-0000-0000-0000-00000000bc01')$$,
  '23514', null, 'a url outside /app is refused');
select throws_ok(
  $$insert into public.notification_broadcasts (title, body, url, audience, created_by)
    values ('Título', 'Cuerpo', 'https://otro.mx/avisos', '{"kind":"all"}'::jsonb, '00000000-0000-0000-0000-00000000bc01')$$,
  '23514', null, 'an absolute url is refused');
select throws_ok(
  $$insert into public.notification_broadcasts (title, body, url, audience, status, created_by)
    values ('Título', 'Cuerpo', '/app/avisos', '{"kind":"all"}'::jsonb, 'paused', '00000000-0000-0000-0000-00000000bc01')$$,
  '23514', null, 'a status outside scheduled/sent/cancelled is refused');
select is((select count(*)::int from public.notification_broadcasts), 1, 'only the valid row stays');

delete from public.notification_broadcasts;

-- § RLS: a student cannot select or insert; staff insert only their own rows and read all.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000b101", "role": "authenticated"}';
select is((select count(*)::int from public.notification_broadcasts), 0, 'a student reads no broadcast rows');
select throws_ok(
  $$insert into public.notification_broadcasts (title, body, url, audience, created_by)
    values ('Hola', 'Cuerpo', '/app/avisos', '{"kind":"all"}'::jsonb, '00000000-0000-0000-0000-00000000b101')$$,
  '42501', null, 'a student cannot insert a broadcast (is_staff fails the check)');

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000bc01", "role": "authenticated"}';
select lives_ok(
  $$insert into public.notification_broadcasts (id, title, body, url, audience, created_by, created_at)
    values ('00000000-0000-0000-0000-00000000bc21', 'Hola', 'Cuerpo', '/app/avisos', '{"kind":"all"}'::jsonb,
            '00000000-0000-0000-0000-00000000bc01', now() - interval '1 hour')$$,
  'staff insert their own broadcast');
select throws_ok(
  $$insert into public.notification_broadcasts (title, body, url, audience, created_by)
    values ('Hola', 'Cuerpo', '/app/avisos', '{"kind":"all"}'::jsonb, '00000000-0000-0000-0000-00000000b101')$$,
  '42501', null, 'staff cannot insert a broadcast with another created_by');
select is((select count(*)::int from public.notification_broadcasts), 1, 'staff read the broadcast rows');
select throws_ok(
  $$update public.notification_broadcasts set status = 'cancelled'$$,
  '42501', null, 'staff cannot update a broadcast directly (no update grant)');
select throws_ok(
  $$delete from public.notification_broadcasts$$,
  '42501', null, 'staff cannot delete a broadcast directly (no delete grant)');

-- broadcast_recipients is staff-only for signed-in callers.
select is((select count(*)::int from public.broadcast_recipients('{"kind":"all"}'::jsonb)), 6,
  'the all audience resolves every student profile');
reset role;

-- § Audience kinds. Stories: u1 trained yesterday, u2 trained 9 days ago and starts tomorrow,
-- u3 is finished (status still active), u4 never trained, u5 only program 2, u6 nothing.
select results_eq(
  $$select user_id from public.broadcast_recipients('{"kind":"all"}'::jsonb) order by user_id$$,
  $$values ('00000000-0000-0000-0000-00000000b101'::uuid), ('00000000-0000-0000-0000-00000000b102'),
           ('00000000-0000-0000-0000-00000000b103'), ('00000000-0000-0000-0000-00000000b104'),
           ('00000000-0000-0000-0000-00000000b105'), ('00000000-0000-0000-0000-00000000b106')$$,
  'all resolves every student profile, not the coach');
select results_eq(
  $$select user_id from public.broadcast_recipients('{"kind":"program","program_id":"00000000-0000-0000-0000-00000000ba51"}'::jsonb) order by user_id$$,
  $$values ('00000000-0000-0000-0000-00000000b101'::uuid), ('00000000-0000-0000-0000-00000000b102'),
           ('00000000-0000-0000-0000-00000000b103'), ('00000000-0000-0000-0000-00000000b104')$$,
  'program resolves the distinct active enrollments of that program');
select results_eq(
  $$select user_id from public.broadcast_recipients('{"kind":"program","program_id":"00000000-0000-0000-0000-00000000ba52"}'::jsonb)$$,
  $$values ('00000000-0000-0000-0000-00000000b105'::uuid)$$,
  'program resolves the other program''s student');
select results_eq(
  $$select user_id from public.broadcast_recipients('{"kind":"not_started"}'::jsonb)$$,
  $$values ('00000000-0000-0000-0000-00000000b102'::uuid)$$,
  'not_started resolves the students whose active enrollment starts after today');
select results_eq(
  $$select user_id from public.broadcast_recipients('{"kind":"finished"}'::jsonb)$$,
  $$values ('00000000-0000-0000-0000-00000000b103'::uuid)$$,
  'finished resolves the students with a finished enrollment');
select results_eq(
  $$select user_id from public.broadcast_recipients('{"kind":"inactive","days":7}'::jsonb) order by user_id$$,
  $$values ('00000000-0000-0000-0000-00000000b102'::uuid), ('00000000-0000-0000-0000-00000000b103'),
           ('00000000-0000-0000-0000-00000000b104'), ('00000000-0000-0000-0000-00000000b105')$$,
  'inactive 7: everyone without a completed session in the last 7 days (u2''s is 9 days old)');
select results_eq(
  $$select user_id from public.broadcast_recipients('{"kind":"inactive","days":10}'::jsonb) order by user_id$$,
  $$values ('00000000-0000-0000-0000-00000000b103'::uuid), ('00000000-0000-0000-0000-00000000b104'),
           ('00000000-0000-0000-0000-00000000b105')$$,
  'inactive 10: u2''s 9-day-old session now counts as recent');
select results_eq(
  $$select user_id from public.broadcast_recipients('{"kind":"membership_expiring"}'::jsonb)$$,
  $$values ('00000000-0000-0000-0000-00000000b101'::uuid)$$,
  'membership_expiring resolves the memberships ending within 7 days');
select results_eq(
  $$select user_id from public.broadcast_recipients('{"kind":"student","user_id":"00000000-0000-0000-0000-00000000b105"}'::jsonb)$$,
  $$values ('00000000-0000-0000-0000-00000000b105'::uuid)$$,
  'student resolves that one student profile');
select is((select count(*)::int from public.broadcast_recipients('{"kind":"student","user_id":"00000000-0000-0000-0000-00000000bc01"}'::jsonb)), 0,
  'student resolves nothing for the coach');

-- § Bad audiences raise 22023.
select throws_ok(
  $$select public.broadcast_recipients('{"kind":"program"}'::jsonb)$$,
  '22023', null, 'a program audience without program_id is refused');
select throws_ok(
  $$select public.broadcast_recipients('{"kind":"program","program_id":"no-uuid"}'::jsonb)$$,
  '22023', null, 'a program audience with a malformed program_id is refused');
select throws_ok(
  $$select public.broadcast_recipients('{"kind":"inactive","days":0}'::jsonb)$$,
  '22023', null, 'inactive with days 0 is refused');
select throws_ok(
  $$select public.broadcast_recipients('{"kind":"inactive","days":366}'::jsonb)$$,
  '22023', null, 'inactive with days 366 is refused');
select throws_ok(
  $$select public.broadcast_recipients('{"kind":"inactive","days":2.5}'::jsonb)$$,
  '22023', null, 'inactive with a fractional days is refused');
select throws_ok(
  $$select public.broadcast_recipients('{"kind":"inactive"}'::jsonb)$$,
  '22023', null, 'inactive without days is refused');
select throws_ok(
  $$select public.broadcast_recipients('{"kind":"student"}'::jsonb)$$,
  '22023', null, 'a student audience without user_id is refused');
select throws_ok(
  $$select public.broadcast_recipients('{"kind":"student","user_id":"nope"}'::jsonb)$$,
  '22023', null, 'a student audience with a malformed user_id is refused');
select throws_ok(
  $$select public.broadcast_recipients('{"kind":"whoever"}'::jsonb)$$,
  '22023', null, 'an unknown kind is refused');
select throws_ok(
  $$select public.broadcast_recipients('[]'::jsonb)$$,
  '22023', null, 'a non-object audience is refused');

-- § Service role: it resolves audiences and writes the delivery state directly (RLS bypassed).
set local role service_role;
select is((select count(*)::int from public.broadcast_recipients('{"kind":"all"}'::jsonb)), 6,
  'the service-role cron resolves audiences too');
update public.notification_broadcasts
  set status = 'sent', sent_at = now(), recipients_count = 6
  where id = '00000000-0000-0000-0000-00000000bc21';
select is((select status from public.notification_broadcasts where id = '00000000-0000-0000-0000-00000000bc21'), 'sent',
  'the service role marks a broadcast sent');
select is((select recipients_count from public.notification_broadcasts where id = '00000000-0000-0000-0000-00000000bc21'), 6,
  'and records the recipient count');
select is((select sent_at is not null from public.notification_broadcasts where id = '00000000-0000-0000-0000-00000000bc21'), true,
  'and stamps sent_at');
select is((select updated_at > created_at from public.notification_broadcasts where id = '00000000-0000-0000-0000-00000000bc21'), true,
  'and the set_updated_at trigger stamped updated_at after the insert');
reset role;

-- § cancel_broadcast: staff-only, only scheduled rows, boolean answer.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000b101", "role": "authenticated"}';
select throws_ok(
  $$select public.cancel_broadcast('00000000-0000-0000-0000-00000000bc21')$$,
  '42501', null, 'a student cannot cancel a broadcast');

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000bc01", "role": "authenticated"}';
insert into public.notification_broadcasts (id, title, body, url, audience, created_by) values
  ('00000000-0000-0000-0000-00000000bc22', 'Segundo', 'Cuerpo', '/app', '{"kind":"all"}'::jsonb,
   '00000000-0000-0000-0000-00000000bc01');
select is(public.cancel_broadcast('00000000-0000-0000-0000-00000000bc22'), true,
  'a staff member cancels a scheduled broadcast');
select is((select status from public.notification_broadcasts where id = '00000000-0000-0000-0000-00000000bc22'), 'cancelled',
  'and the row reads cancelled');
select is(public.cancel_broadcast('00000000-0000-0000-0000-00000000bc22'), false,
  'cancelling an already-cancelled broadcast answers false');
select is(public.cancel_broadcast('00000000-0000-0000-0000-00000000bc21'), false,
  'cancelling a sent broadcast answers false');
select is(public.cancel_broadcast('00000000-0000-0000-0000-000000000000'), false,
  'cancelling a broadcast that does not exist answers false');
select is((select status from public.notification_broadcasts where id = '00000000-0000-0000-0000-00000000bc21'), 'sent',
  'the sent broadcast stays sent');

reset role;
select * from finish();
rollback;
